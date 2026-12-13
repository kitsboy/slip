// Fixed exchange in browser tests only; scripts/demo-check.mjs exercises the real provider.
export async function marketFixture(page){
 await page.route('https://api.coingecko.com/api/v3/simple/price?*', route=>{
 const last_updated_at=Math.floor(Date.now()/1000);
 return route.fulfill({json:{bitcoin:{last_updated_at,usd:51234.56,cad:70321.98,jpy:7654321,gbp:42123.45,eur:47567.89,aud:78456.78},litecoin:{last_updated_at,usd:40.12,cad:55.55,jpy:6101,gbp:33,eur:37,aud:61}}});
 });
}
