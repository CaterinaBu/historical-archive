const check='VKWebAppCheckNativeAds', show='VKWebAppShowNativeAds';

async function bounded(operation, ms) {
  let timer;
  try {
    return await Promise.race([operation(),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),ms);})]);
  } catch { return false; }
  finally { clearTimeout(timer); }
}

export function available(bridge,format) {
  return bounded(async()=>{
    if (!await bridge?.supportsAsync?.(check) || !await bridge.supportsAsync(show)) return false;
    return (await bridge.send(check,{ad_format:format}))?.result===true;
  },5000);
}

export function displayAd(bridge,format) {
  return bounded(async()=> (await bridge.send(show,{ad_format:format}))?.result===true,180000);
}
