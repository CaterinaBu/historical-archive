import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { createArchiveContent } from '../content/load.js';
import { collectionLesson } from '../content/collection-training.js';
import { starterQuestionGroups } from '../content/starter-quiz.js';
import { dailyQuestionRecords, dailyValuePools, displayField, factValueKeys, filmDetails, filmExclusions, normalize } from '../daily.js';
import { createQuizBank } from '../questions.js';

async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
}

const data = createArchiveContent(...await Promise.all([
  '../data/historical_archive_data.json',
  '../content/dialogues/istoricheskiy_arhiv_dialogues.json',
  '../content/salary/salary-jokes.json',
  '../assets/avatars/manifest.json',
  '../assets/audio/manifest.json',
].map(readJson)));
const quiz = createQuizBank(data);

test('the quiz reaches each collection fact before reusing restored questions', () => {
  const restored = {};
  const expectedCount = Object.keys(data.facts).length;
  assert.equal(new Set(data.questions.map(question => question.fact)).size, expectedCount);
  let remaining = expectedCount;
  while (remaining > 0) {
    const questions = quiz.start(restored, () => 0.618);
    assert.equal(questions.length, 10);
    assert.equal(new Set(questions.map(question => question.fact)).size, 10);
    const unopened = questions.filter(question => !restored[question.fact]);
    assert.equal(unopened.length, Math.min(remaining, 10));
    for (const question of unopened) {
      assert.match(question.text, /[^.!?]\?$/u, question.id);
      const fact = data.facts[question.fact];
      if (fact.field === 'Государство') assert.match(question.text, /^С каким правителем связа/u);
      if (fact.field === 'Научный труд') assert.doesNotMatch(question.text, /««|»»/u);
      if (fact.field === 'Сторона конфликта') {
        assert.equal(question.text, `${fact.value}. Кто выступал на этой стороне в военном конфликте?`);
      }
      assert.equal(question.person, fact.person);
      assert.equal(question.optionIds[question.right], question.person);
      assert.equal(question.options[question.right], data.people[question.person].name);
      assert.equal(new Set(question.options.map(normalize)).size, 4);
      for (const id of question.optionIds) {
        assert.equal(data.people[id].category, data.people[question.person].category);
        if (id === question.person) continue;
        assert.ok(!factValueKeys(fact).some(key => quiz.factValues.get(id).has(key)));
        if (displayField(fact.field) === 'Известный фильм') {
          const title = normalize(filmDetails(fact.value).title);
          const otherTitles = data.people[id].facts.map(id => data.facts[id])
            .filter(item => displayField(item.field) === 'Известный фильм')
            .map(item => filmDetails(item.value).title);
          assert.ok(![...otherTitles, ...(filmExclusions[id] ?? [])].map(normalize).includes(title));
        }
      }
      restored[question.fact] = true;
    }
    remaining -= unopened.length;
  }
  assert.equal(Object.keys(restored).length, expectedCount);
  assert.equal(quiz.start(restored).length, 10);
});

test('every figure in the daily quiz has four distinct options per fact', () => {
  const pools = dailyValuePools(data);
  for (const [person, { facts }] of Object.entries(data.people)) {
    const records = dailyQuestionRecords(data, person, pools, quiz.factValues);
    assert.deepEqual(records.map(record => record.fact), facts);
    for (const { text, answer, primary, fallback, fact } of records) {
      assert.match(text, /[^.!?]\?$/u, person);
      const field = data.facts[fact].field;
      if (field === 'Срок правления, лет') {
        assert.equal(text, 'Сколько длилось правление этой исторической личности?');
      }
      if (field === 'Художественное направление') {
        assert.equal(text, 'С каким художественным направлением связано творчество этой личности?');
      }
      const variants = [answer, ...primary, ...fallback].map(normalize);
      assert.ok(variants.length >= 4, person);
      assert.equal(new Set(variants).size, variants.length, person);
    }
  }
});

test('starter rounds keep ten recognizable questions with increasingly similar answers', () => {
  const firstQuestionIds = new Set(starterQuestionGroups[0].map(([id]) => id));
  const secondQuestionIds = new Set(starterQuestionGroups[1].map(([id]) => id));
  assert.ok([...firstQuestionIds].every(id => !secondQuestionIds.has(id)));
  for (const [stage, pool] of [firstQuestionIds, secondQuestionIds].entries()) {
    const allRestored = Object.fromEntries(Object.keys(data.facts).map(id => [id, true]));
    for (const restored of [{}, allRestored]) {
      const questions = quiz.start(restored, () => 0.25, stage);
      assert.equal(new Set(questions.map(question => question.fact)).size, 10);
      for (const question of questions) {
        assert.ok(pool.has(question.id));
        assert.equal(new Set(question.options).size, 4);
        assert.equal(question.optionIds[question.right], question.person);
        assert.equal(data.people[question.person].category, 'Писатели');
        assert.equal(question.optionIds.filter(id => data.people[id].category === 'Писатели').length, stage + 1);
      }
    }
  }
});

test('both quizzes exclude individual states from a combined state answer', () => {
  const peter = 'PERSON_0008';
  const states = 'FACT_0045';
  assert.equal(data.people[peter].name, 'Пётр I Великий');
  const sameState = new Set(Object.values(data.facts)
    .filter(({field,value}) => field === 'Государство' && ['Русское царство', 'Российская империя'].includes(value))
    .map(({person}) => person));
  assert.ok(sameState.size > 0);
  assert.ok(quiz.factValues.get(peter).has('российская империя'));
  assert.ok(quiz.factValues.get(peter).has('русское царство'));
  const restored = Object.fromEntries(Object.keys(data.facts).filter(id => id !== states).map(id => [id, true]));
  const ordinary = quiz.start(restored, () => 0.25).find(question => question.fact === states);
  assert.ok(ordinary.optionIds.every(id => !sameState.has(id)));
  const daily = dailyQuestionRecords(data, peter, dailyValuePools(data), quiz.factValues)
    .find(question => question.fact === states);
  for (const option of [...daily.primary,...daily.fallback]) {
    assert.ok(!['Русское царство', 'Российская империя'].includes(option));
  }
});

test('the original story and asset manifests resolve to the resources used by the interface', async () => {
  assert.equal(Object.keys(data.categoryLines).length, data.story.storylines.length);
  for (const line of data.story.storylines) {
    assert.equal(line.chapters.length, 30);
    assert.ok(Object.values(data.categoryLines).includes(line.id));
  }
  assert.equal(data.story.prologue.cards.length,14);
  const practice = data.story.prologue.cards.flatMap(card => card.question ? [card.question] : []);
  assert.deepEqual(practice.map(question => question.options[question.right]),
    ['Гарри Гудини','Будапешт','1874','Эрик Вайс','Гарри Гудини']);
  assert.ok(practice.every(question => question.options.length === 4));
  assert.deepEqual(practice.map(question => question.hint ?? null),[null,null,'exclude','retry','expert']);
  assert.equal(practice[2].options[practice[2].exclude],'1885');
  assert.ok(!data.categories.includes(collectionLesson.category));
  for (const person of [collectionLesson.houdini, collectionLesson.robertHoudin]) {
    assert.equal(person.facts.length, 5);
    assert.ok(!data.people[person.id]);
  }
  assert.equal(Object.keys(data.finds).length, 30);
  assert.equal(data.salaryJokes.length, 100);
  await Promise.all([
    ...Object.values(data.images),
    ...Object.values(data.audio).map(asset => asset.src),
    collectionLesson.icon, collectionLesson.houdini.portrait, collectionLesson.robertHoudin.portrait,
  ].map(path => access(new URL(`../${path}`, import.meta.url))));
});

test('Область науки: перестановка дисциплин не создаёт другой ответ', () => {
  const pools = dailyValuePools(data);
  let checked = 0;
  for (const person of Object.keys(data.people)) {
    if (!data.people[person].facts.some(id => displayField(data.facts[id].field) === 'Область науки')) continue;
    for (const q of dailyQuestionRecords(data, person, pools, quiz.factValues)) {
      if (displayField(data.facts[q.fact].field) !== 'Область науки') continue;
      const keys = [q.answer, ...q.primary, ...q.fallback].map(value =>
        value.split(';').map(normalize).sort().join(';'));
      assert.equal(new Set(keys).size, keys.length, q.fact);
      checked++;
    }
  }
  assert.ok(checked > 0);
});
