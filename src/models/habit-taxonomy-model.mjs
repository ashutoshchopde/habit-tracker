'use strict';

const DEFAULT_CATEGORIES=Object.freeze([
  'Health','Fitness','Learning','Work','Mindfulness','Personal','Other'
]);
const MAX_CUSTOM_CATEGORIES=20;
const MAX_CATEGORY_LENGTH=30;
const MAX_HABIT_TAGS=8;
const MAX_TAG_LENGTH=24;
const CATEGORY_LABEL_RE=/^[\p{L}\p{N}][\p{L}\p{M}\p{N} &'’_-]*$/u;
const TAG_LABEL_RE=/^[\p{L}\p{N}#][\p{L}\p{M}\p{N}# &'’._/+:-]*$/u;

function normalizeLabel(value,maximum,pattern){
  if(typeof value!=='string') return '';
  const clean=value.normalize('NFC').trim().replace(/\s+/gu,' ');
  if(!clean || Array.from(clean).length>maximum || !pattern.test(clean)) return '';
  return clean;
}

function sanitizeCustomCategories(value){
  if(!Array.isArray(value)) return [];
  const seen=new Set(DEFAULT_CATEGORIES.map(category=>category.toLocaleLowerCase()));
  const clean=[];
  for(const item of value){
    const category=normalizeLabel(item,MAX_CATEGORY_LENGTH,CATEGORY_LABEL_RE);
    if(!category) continue;
    const key=category.toLocaleLowerCase();
    if(seen.has(key)) continue;
    seen.add(key);
    clean.push(category);
    if(clean.length>=MAX_CUSTOM_CATEGORIES) break;
  }
  return clean;
}

function getCategories(customCategories){
  return [...DEFAULT_CATEGORIES,...sanitizeCustomCategories(customCategories)];
}

function sanitizeCategory(value,customCategories){
  const candidate=normalizeLabel(value,MAX_CATEGORY_LENGTH,CATEGORY_LABEL_RE);
  if(!candidate) return 'Personal';
  const match=getCategories(customCategories).find(category=>
    category.toLocaleLowerCase()===candidate.toLocaleLowerCase()
  );
  return match || 'Personal';
}

function validateCustomCategory(value,currentCategories){
  const category=normalizeLabel(value,MAX_CATEGORY_LENGTH,CATEGORY_LABEL_RE);
  if(!category) return {valid:false,error:'invalid-category'};
  const current=sanitizeCustomCategories(currentCategories);
  const all=getCategories(current);
  if(all.some(existing=>existing.toLocaleLowerCase()===category.toLocaleLowerCase())){
    return {valid:false,error:'duplicate-category'};
  }
  if(current.length>=MAX_CUSTOM_CATEGORIES){
    return {valid:false,error:'category-limit'};
  }
  return {
    valid:true,
    value:category,
    categories:[...current,category]
  };
}

function sanitizeTags(value){
  if(!Array.isArray(value)) return [];
  const seen=new Set();
  const clean=[];
  for(const item of value){
    const tag=normalizeLabel(item,MAX_TAG_LENGTH,TAG_LABEL_RE);
    if(!tag) continue;
    const key=tag.toLocaleLowerCase();
    if(seen.has(key)) continue;
    seen.add(key);
    clean.push(tag);
    if(clean.length>=MAX_HABIT_TAGS) break;
  }
  return clean;
}

function parseTagText(value){
  if(Array.isArray(value)) return sanitizeTags(value);
  if(typeof value!=='string') return [];
  return sanitizeTags(value.split(/[,;\n\r]+/u));
}

export const HabitTaxonomyModel=Object.freeze({
  DEFAULT_CATEGORIES,
  MAX_CUSTOM_CATEGORIES,
  MAX_CATEGORY_LENGTH,
  MAX_HABIT_TAGS,
  MAX_TAG_LENGTH,
  sanitizeCustomCategories,
  getCategories,
  sanitizeCategory,
  validateCustomCategory,
  sanitizeTags,
  parseTagText
});
