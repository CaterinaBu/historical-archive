import test from 'node:test';
import assert from 'node:assert/strict';
import {available, displayAd} from '../ads.js';

test('VK ads require support and an explicit positive result',async()=>{
  for(const format of ['reward','interstitial']) {
    const calls=[];
    const bridge={supportsAsync:async()=>true,send:async(name,params)=>{
      assert.equal(params.ad_format,format);
      calls.push(name);
      return {result:true};
    }};
    assert.equal(await available(bridge,format),true);
    assert.deepEqual(calls,['VKWebAppCheckNativeAds']);
    assert.equal(await displayAd(bridge,format),true);
    assert.equal(calls[1],'VKWebAppShowNativeAds');
    for(const result of [false,undefined,'true']) {
      bridge.send=async()=>({result});
      assert.equal(await available(bridge,format),false);
      assert.equal(await displayAd(bridge,format),false);
    }
    bridge.send=async()=>{throw Error('cancelled');};
    assert.equal(await displayAd(bridge,format),false);
    assert.equal(await available(undefined,format),false);
  }
});

import {bannerPosition,deskBanner} from '../ads.js';
test('Banner placement and late VK response after leaving the desk',async()=>{
  const phone={width:360,height:640,home:true,eligible:true};
  assert.equal(bannerPosition(phone),'top');
  assert.equal(bannerPosition({...phone,desktop:true}),'bottom');
  for(const change of [{home:false},{eligible:false},{blocked:true},{height:400}])
    assert.equal(bannerPosition({...phone,...change}),null);
  let finish,painted=null,hides=0;
  const sync=deskBanner({supportsAsync:async()=>true,send:name=>{
    if(name==='VKWebAppHideBannerAd') return ++hides;
    return new Promise(resolve=>{finish=resolve;});
  }},value=>{painted=value;});
  const pending=sync('top');
  await new Promise(setImmediate);
  sync(null);
  finish({result:true,banner_location:'top',banner_height:50,layout_type:'resize'});
  await pending;
  assert.equal(painted,null);
  assert.equal(hides,1);
});
