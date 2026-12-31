const path = require('node:path');
module.exports = async function loadBundledPage(page) {
  const url='https://appassets.androidplatform.net/';
  const root=process.env.MANKA_TEST_ASSETS||path.resolve('app/src/main/assets');
  const unexpected=[];
  await page.context().setOffline(true);
  await page.route('**/*', route=>{
    const uri=route.request().url();
    if(!uri.startsWith(url)){
      unexpected.push(uri);
      return route.abort();
    }
    const asset=uri.slice(url.length);
    if(!/^[a-z0-9_/-]+\.(js|html|css|svg|txt)$/i.test(asset))return route.abort();
    return route.fulfill({path:path.join(root,asset)});
  });
  await page.goto(url+'index.html');
  return unexpected;
};
