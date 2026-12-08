import * as Y from 'yjs';
import {WebsocketProvider} from 'y-websocket';
import {EditorView,keymap,lineNumbers,highlightActiveLine,drawSelection,Decoration} from '@codemirror/view';
import {EditorState,EditorSelection,StateEffect,StateField} from '@codemirror/state';
import {defaultKeymap,indentWithTab} from '@codemirror/commands';
import {search,searchKeymap,openSearchPanel} from '@codemirror/search';
import {StreamLanguage,HighlightStyle,syntaxHighlighting,bracketMatching} from '@codemirror/language';
import {closeBrackets,closeBracketsKeymap,autocompletion,acceptCompletion} from '@codemirror/autocomplete';
import {tags as t} from '@lezer/highlight';
import {diffLines} from 'diff';
import {yCollab} from 'y-codemirror.next';
import {typstSource} from './typst-complete.js';

const typst=StreamLanguage.define({token(s){
  if(s.sol()&&s.match(/^=+\s.*/))return 'heading';
  if(s.match('//')){s.skipToEnd();return 'comment'}
  if(s.match(/^"(?:[^"\\]|\\.)*"?/))return 'string';
  if(s.match(/^#[A-Za-z_][\w.-]*/))return 'keyword';
  if(s.match(/^\$[^$]*\$?/))return 'atom';
  if(s.match(/^\*[^*\n]+\*/))return 'strong';
  if(s.match(/^_[^_\n]+_/))return 'emphasis';
  if(s.match(/^\d+(\.\d+)?(pt|cm|mm|em|%|in)?/))return 'number';
  s.next();return null;
},languageData:{commentTokens:{line:'//',block:{open:'/*',close:'*/'}}}});
const wrap=(o,c)=>view=>{
  const st=view.state;if(st.readOnly)return false;
  view.dispatch(st.changeByRange(r=>{
    const before=st.sliceDoc(Math.max(0,r.from-o.length),r.from),after=st.sliceDoc(r.to,r.to+c.length);
    if(before===o&&after===c)return{changes:[{from:r.from-o.length,to:r.from},{from:r.to,to:r.to+c.length}],range:EditorSelection.range(r.from-o.length,r.to-o.length)};
    if(r.empty)return{changes:{from:r.from,insert:o+c},range:EditorSelection.cursor(r.from+o.length)};
    return{changes:[{from:r.from,insert:o},{from:r.to,insert:c}],range:EditorSelection.range(r.from+o.length,r.to+o.length)};
  }),{scrollIntoView:true,userEvent:'input'});
  return true;
};
const editKeys=[{key:'Mod-b',run:wrap('*','*'),preventDefault:true},{key:'Mod-i',run:wrap('_','_'),preventDefault:true},
  {key:'Mod-u',run:wrap('#underline[',']'),preventDefault:true},{key:'Mod-h',run:openSearchPanel,preventDefault:true},
  {key:'Mod-Shift-k',run:()=>true,preventDefault:true}];   // Cite (opened by the page). Without this the default keymap deletes the line too
const hl=HighlightStyle.define([
  {tag:t.heading,color:'#7c6cff',fontWeight:'bold'},{tag:t.comment,color:'#8d95a8',fontStyle:'italic'},
  {tag:t.string,color:'#3a9d6b'},{tag:t.keyword,color:'#d6538b'},{tag:t.atom,color:'#3b82f6'},
  {tag:t.number,color:'#b7791f'},{tag:t.strong,fontWeight:'bold'},{tag:t.emphasis,fontStyle:'italic'}]);
const theme=EditorView.theme({
  '&':{height:'100%',color:'var(--text)',backgroundColor:'var(--panel)'},
  '.cm-scroller':{fontFamily:'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',fontSize:'13.5px',lineHeight:'1.55'},
  '.cm-gutters':{backgroundColor:'var(--panel)',color:'var(--muted)',border:'none'},
  '.cm-activeLine,.cm-activeLineGutter':{backgroundColor:'rgba(128,128,160,.12)'},
  '&.cm-focused':{outline:'none'},'.cm-cursor':{borderLeftColor:'var(--text)'},
  '.cm-tooltip':{backgroundColor:'var(--panel)',color:'var(--text)',border:'1px solid var(--border)',borderRadius:'8px',boxShadow:'0 6px 24px rgba(0,0,0,.18)'},
  '.cm-tooltip.cm-tooltip-autocomplete > ul':{fontFamily:'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',fontSize:'12.5px',maxHeight:'260px'},
  '.cm-tooltip-autocomplete ul li':{padding:'3px 10px'},
  '.cm-tooltip-autocomplete ul li[aria-selected]':{backgroundColor:'var(--accent)',color:'var(--accent-t)'},
  '.cm-completionDetail':{color:'var(--muted)',fontStyle:'normal',marginLeft:'.8em'},
  '.cm-tooltip-autocomplete ul li[aria-selected] .cm-completionDetail':{color:'inherit',opacity:'.8'},
  '.cm-completionIcon':{opacity:'.6'},
  '.cm-panels':{backgroundColor:'var(--panel)',color:'var(--text)',borderColor:'var(--border)'},
  '.cm-panels-top':{borderBottom:'1px solid var(--border)'},
  '.cm-search':{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'4px 6px',padding:'8px 30px 8px 10px',fontSize:'13px'},
  '.cm-search br':{display:'none'},
  '.cm-search input.cm-textfield':{backgroundColor:'var(--bg)',color:'var(--text)',border:'1px solid var(--border)',borderRadius:'6px',padding:'4px 8px',margin:'0',width:'170px'},
  '.cm-search button.cm-button':{backgroundImage:'none',backgroundColor:'var(--bg)',color:'var(--text)',border:'1px solid var(--border)',borderRadius:'6px',padding:'3px 9px',margin:'0'},
  '.cm-search label':{display:'inline-flex',alignItems:'center',gap:'3px',color:'var(--muted)',fontSize:'12px'},
  '.cm-search [name=close]':{color:'var(--muted)',right:'8px',top:'6px'},
  '.cm-cmt':{backgroundColor:'rgba(255,200,0,.2)',borderBottom:'2px solid rgba(235,165,0,.75)',cursor:'pointer'},'.cm-cmt.on':{backgroundColor:'rgba(255,200,0,.45)'},
  '.cm-searchMatch':{backgroundColor:'rgba(255,200,0,.28)',outline:'1px solid rgba(255,200,0,.5)'},
  '.cm-searchMatch-selected':{backgroundColor:'rgba(108,99,255,.38)'}});
const setMarks=StateEffect.define();
const markField=StateField.define({create:()=>Decoration.none,
  update(v,tr){v=v.map(tr.changes);for(const e of tr.effects)if(e.is(setMarks))v=Decoration.set(e.value.filter(m=>m.to>m.from).map(m=>Decoration.mark({class:'cm-cmt'+(m.on?' on':''),attributes:{'data-cid':m.id}}).range(m.from,m.to)),true);return v},
  provide:f=>EditorView.decorations.from(f)});
function setCommentMarks(view,marks){try{view.dispatch({effects:setMarks.of(marks||[])})}catch{}}
function makeEditor(parent,ytext,awareness,readOnly,names,opts){
  opts=opts||{};
  return new EditorView({parent,state:EditorState.create({doc:ytext.toString(),extensions:[
    lineNumbers(),highlightActiveLine(),drawSelection(),bracketMatching(),closeBrackets(),
    autocompletion({override:[typstSource(names||(()=>({files:[],assets:[],labels:[]})))],icons:true,maxRenderedOptions:40}),
    markField,EditorView.domEventHandlers({click(e){const el=e.target&&e.target.closest&&e.target.closest('[data-cid]');if(el&&opts.onMarkClick)opts.onMarkClick(el.dataset.cid)}}),
    keymap.of([{key:'Mod-Alt-m',run:()=>{if(opts.onComment)opts.onComment();return true},preventDefault:true},{key:'Mod-Shift-l',run:()=>{if(opts.onComment)opts.onComment();return true},preventDefault:true}]),
    search({top:true}),keymap.of([{key:'Tab',run:acceptCompletion},...editKeys,...searchKeymap,...closeBracketsKeymap,...defaultKeymap,indentWithTab]),
    typst,syntaxHighlighting(hl),theme,EditorView.lineWrapping,
    yCollab(ytext,awareness),EditorState.readOnly.of(!!readOnly),EditorView.editable.of(!readOnly)]})});
}
window.Collab={Y,WebsocketProvider,makeEditor,diffLines,setCommentMarks};
