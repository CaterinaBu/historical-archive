import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {test} from 'node:test';
import {createArchiveAudio} from '../audio.js';

test('VK and tab visibility both pause sound, including during a pending resume', async t => {
  let context;
  class AudioContext {
    state = 'running';
    currentTime = 0;
    sources = [];
    changes = [];
    constructor() {context=this;}
    createGain() {return {gain:{setTargetAtTime() {}},connect() {}};}
    async decodeAudioData() {
      return {sampleRate:10,numberOfChannels:1,getChannelData:()=>new Float32Array(40)};
    }
    createBufferSource() {
      const source = {connect() {},start() {},stop() {this.stopped=true;}};
      this.sources.push(source);
      return source;
    }
    change(state) {
      return new Promise(resolve=>this.changes.push({state,finish:()=>{
        this.state=state;
        resolve();
      }}));
    }
    suspend() {return this.change('suspended');}
    resume() {return this.change('running');}
  }
  const browserDocument = {hidden:false};
  globalThis.document=browserDocument;
  globalThis.window={AudioContext};
  t.after(()=>{
    delete globalThis.window;
    delete globalThis.document;
  });
  const downloads = [];
  t.mock.method(globalThis,'fetch',async url=>{
    downloads.push(url);
    return {ok:true,arrayBuffer:async()=>new ArrayBuffer(0)};
  });

  const files = {
    background:{src:'/music',loop:{start:1,end:3,crossfade:.2,cueInterval:1,cuePhase:0}},
    correct:{src:'/effect'},
  };
  const sound = createArchiveAudio(files);
  const options = {audioConfigured:true,music:true,effects:true,musicVolume:40,effectsVolume:60};
  const finish = async state => {
    assert.equal(context.changes.length,1);
    const operation=context.changes.shift();
    assert.equal(operation.state,state);
    operation.finish();
    await setImmediate();
  };

  sound.setViewHidden(true);
  sound.unlock(options);
  assert.equal(context,undefined);
  sound.setViewHidden(false);
  sound.unlock({...options,music:false,effects:false});
  assert.deepEqual(downloads,[]);
  sound.unlock({...options,effects:false});
  sound.unlock({...options,effects:false});
  await setImmediate();
  assert.deepEqual(downloads,['/music']);
  sound.update(options);
  sound.unlock(options);
  await setImmediate();
  assert.deepEqual(downloads,['/music','/effect']);
  sound.play('correct');
  const [music,effect] = context.sources;
  assert.equal(context.sources.length,2);

  sound.setViewHidden(true);
  assert.equal(effect.stopped,true);
  sound.play('correct');
  assert.equal(context.sources.length,2);
  browserDocument.hidden=true;
  sound.setViewHidden(false);
  await finish('suspended');
  assert.equal(context.changes.length,0);

  browserDocument.hidden=false;
  sound.visibility();
  sound.setViewHidden(true);
  await finish('running');
  await finish('suspended');
  sound.setViewHidden(false);
  await finish('running');
  assert.equal(context.sources[0],music);
  assert.equal(context.sources.length,2);
  assert.notEqual(music.stopped,true);

  sound.setViewHidden(true);
  await finish('suspended');
  sound.update({...options,music:false,effects:false});
  sound.setViewHidden(false);
  assert.equal(music.stopped,true);
  assert.equal(context.changes.length,0);

  const effectsOnly = createArchiveAudio(files);
  effectsOnly.unlock({...options,music:false});
  await setImmediate();
  assert.deepEqual(downloads,['/music','/effect','/effect']);
  assert.equal(context.sources.length,0);
});
