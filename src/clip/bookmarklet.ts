/**
 * Bookmarklet (#33, Tier 2): sends the page URL, title and the current
 * selection's HTML to the app via `forgetmenote://clip`. The app always shows
 * a preview before saving anything.
 */
const SOURCE = `(()=>{
const s=getSelection();let h='';
if(s&&s.rangeCount&&!s.isCollapsed){const d=document.createElement('div');
for(let i=0;i<s.rangeCount;i++)d.appendChild(s.getRangeAt(i).cloneContents());h=d.innerHTML.slice(0,200000)}
location.href='forgetmenote://clip?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title)+(h?'&selection='+encodeURIComponent(h):'')
})()`;

export const BOOKMARKLET = `javascript:${encodeURI(SOURCE.replace(/\n/g, ""))}`;

/** The JavaScript a browser runs when the bookmarklet is clicked. */
export function bookmarkletSource(): string {
  return decodeURI(BOOKMARKLET.slice("javascript:".length));
}
