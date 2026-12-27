'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
let model;
const ready=import('../src/models/habit-taxonomy-model.mjs').then(module=>{
  model=module.HabitTaxonomyModel;
});

test('taxonomy exposes immutable built-in categories and bounded custom-category capacity',async()=>{
  await ready;
  assert.deepEqual([...model.DEFAULT_CATEGORIES],[
    'Health','Fitness','Learning','Work','Mindfulness','Personal','Other'
  ]);
  assert.equal(model.MAX_CUSTOM_CATEGORIES,20);
  assert.equal(model.MAX_CATEGORY_LENGTH,30);
});

test('custom category sanitizer treats missing or malformed collections as empty',async()=>{
  await ready;
  assert.deepEqual(model.sanitizeCustomCategories(null),[]);
  assert.deepEqual(model.getCategories(null),[...model.DEFAULT_CATEGORIES]);
});

test('custom categories are normalized, case-insensitively unique and exclude built-ins',async()=>{
  await ready;
  assert.deepEqual(model.sanitizeCustomCategories([
    '  Outdoors  ','creative   practice','outdoors','health','',
    '<img src=x>','x'.repeat(31),null
  ]),['Outdoors','creative practice']);
  const categories=model.getCategories(['Outdoors','Creative']);
  assert.deepEqual(categories,[...model.DEFAULT_CATEGORIES,'Outdoors','Creative']);
});

test('category validation rejects empty, invalid, duplicate and over-limit values',async()=>{
  await ready;
  assert.equal(model.validateCustomCategory('   ',[]).error,'invalid-category');
  assert.equal(model.validateCustomCategory('<script>',[]).error,'invalid-category');
  assert.equal(model.validateCustomCategory(' health ',[]).error,'duplicate-category');
  assert.equal(model.validateCustomCategory('outdoors',['Outdoors']).error,'duplicate-category');
  assert.equal(model.validateCustomCategory('x'.repeat(31),[]).error,'invalid-category');
  assert.equal(model.validateCustomCategory('Another',Array.from({length:20},(_,i)=>'Category '+i)).error,'category-limit');
  assert.deepEqual(model.validateCustomCategory('  Outdoors  ',[]),{
    valid:true,value:'Outdoors',categories:['Outdoors']
  });
});

test('category values canonicalize to a declared category and unknown values fail closed',async()=>{
  await ready;
  assert.equal(model.sanitizeCategory(' outdoors ',['Outdoors']),'Outdoors');
  assert.equal(model.sanitizeCategory('HEALTH',[]),'Health');
  assert.equal(model.sanitizeCategory('Unlisted',['Outdoors']),'Personal');
  assert.equal(model.sanitizeCategory(null,['Outdoors']),'Personal');
});

test('habit tags normalize, deduplicate, validate and remain bounded',async()=>{
  await ready;
  assert.deepEqual(model.sanitizeTags([
    '  Morning   routine ','morning routine','Outdoor','bad<tag>',
    '', 'a'.repeat(25), 'deep-work', 'Wellness'
  ]),['Morning routine','Outdoor','deep-work','Wellness']);
  assert.equal(model.sanitizeTags(['a','b','c','d','e','f','g','h','i']).length,8);
  assert.deepEqual(model.sanitizeTags({tag:'unsafe'}),[]);
});

test('tag text accepts comma, semicolon and newline separators while preserving order',async()=>{
  await ready;
  assert.deepEqual(model.parseTagText('morning, outdoors; deep work\nreading, MORNING'),[
    'morning','outdoors','deep work','reading'
  ]);
  assert.deepEqual(model.parseTagText(['one','two','one']),['one','two']);
  assert.deepEqual(model.parseTagText(null),[]);
});
