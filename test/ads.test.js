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
