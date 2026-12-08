const check='VKWebAppCheckNativeAds', show='VKWebAppShowNativeAds';

async function bounded(operation, ms) {
  let timer;
  try {
    return await Promise.race([operation(),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),ms);})]);
  } catch (error) {
    const code=error?.error_data?.error_code;
    console.debug('Ошибка рекламного запроса VK',Number.isInteger(code)?code:'без кода');
    return false;
  }
  finally { clearTimeout(timer); }
}

export function available(bridge,format) {
  return bounded(async()=>{
    if (!await bridge?.supportsAsync?.(check) || !await bridge.supportsAsync(show)) {
      console.debug('Этот клиент VK не поддерживает показ рекламы',format);
      return false;
    }
    const result=(await bridge.send(check,{ad_format:format}))?.result===true;
    console.debug('VK проверил доступность рекламы',format,result);
    return result;
  },5000);
}

export async function displayAd(bridge,format) {
  const result=await bounded(async()=> (await bridge.send(show,{ad_format:format}))?.result===true,180000);
  console.debug('VK подтвердил показ рекламы',format,result);
  return result;
}

// VK owns the banner rectangle in resize mode. Keep controls out of the
// adjacent 100px even when the desk scrolls. Never reserve room on no-fill.
export function bannerPosition({home,eligible,blocked,desktop,width,height,active}) {
  if (!home || !eligible || blocked || width<320 || height<(active?480:590)) return null;
  return desktop?'bottom':'top';
}

export function deskBanner(bridge,paint) {
  const show='VKWebAppShowBannerAd', hide='VKWebAppHideBannerAd';
  let wanted=null, visible=null, busy=false, dismissed=false, revision=0;
  const clear=()=>{visible=null;paint(null);};
  const valid=(data,side)=>data?.result===true && data.banner_location===side &&
    data.layout_type==='resize' && data.banner_height>0 && data.banner_height<=110;
  async function remove() {
    clear();
    try { await bridge.send(hide,{}); } catch {}
  }
  async function reconcile() {
    if (busy) return;
    busy=true;
    const rev=revision, side=wanted;
    try {
      if (visible && visible!==side) await remove();
      if (!side || visible || dismissed || !await bridge?.supportsAsync?.(show) ||
          !await bridge.supportsAsync(hide) || rev!==revision) return;
      const data=await bridge.send(show,{banner_location:side,layout_type:'resize',height_type:'compact',orientation:'horizontal'});
      if (data?.result!==true) return;
      if (dismissed || rev!==revision || !valid(data,side)) return await remove();
      visible=side;
      paint(side);
    } catch { clear(); }
    finally {
      busy=false;
      if (rev!==revision) void reconcile();
    }
  }
  bridge?.subscribe?.(({detail})=>{
    if (detail?.type==='VKWebAppBannerAdClosedByUser') {
      dismissed=true;
      clear();
    } else if(detail?.type==='VKWebAppBannerAdUpdated' && visible && !valid(detail.data,visible)) {
      dismissed=true;
      void remove();
    }
  });
  return side=>{
    if (side===wanted) return;
    wanted=side;
    revision++;
    return reconcile();
  };
}
