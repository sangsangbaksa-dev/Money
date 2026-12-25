// Playwright waitForFunction may treat an unresolved Promise as truthy.
// For async browser predicates poll the actual resolved result from Node.
export async function waitForResolved(page,predicate,arg,{timeout=30000}={}){
  const until=Date.now()+timeout;
  do{
    try{if(await page.evaluate(predicate,arg))return;}
    catch(e){if(!/Execution context was destroyed|Cannot find context with specified id/.test(e.message))throw e;}
    await new Promise(resolve=>setTimeout(resolve,50));
  }while(Date.now()<until);
  throw Error('Resolved browser condition did not become true before '+timeout+' ms');
}
