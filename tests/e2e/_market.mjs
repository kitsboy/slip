// Fixed exchange in browser tests only; scripts/demo-check.mjs exercises the real provider.
export async function marketFixture(page){
 await page.route('https://api.coingecko.com/api/v3/simple/price?*', route=>{
 const last_updated_at=Math.floor(Date.now()/1000);
 return route.fulfill({json:{bitcoin:{last_updated_at,usd:51234.56,cad:70321.98,jpy:7654321,gbp:42123.45,eur:47567.89,aud:78456.78,chf:45123.45,nzd:84567.89,sek:524567.89,nok:534567.89,dkk:354567.89,pln:201234.56,czk:1187654.32,huf:18234567.89,sgd:68123.45,hkd:399876.54,brl:256789.12,mxn:901234.56,inr:4276543.21,zar:912345.67},litecoin:{last_updated_at,usd:40.12,cad:55.55,jpy:6101,gbp:33,eur:37,aud:61,chf:35.5,nzd:66.3,sek:412.4,nok:420.1,dkk:278.9,pln:158.2,czk:933.7,huf:14336.2,sgd:53.5,hkd:314.2,brl:201.9,mxn:708.4,inr:3362.1,zar:717.4}}});
 });
}
