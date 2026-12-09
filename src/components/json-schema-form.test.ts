import {describe,expect,it} from 'vitest';
import {initialSchemaValue,validateSchemaValue} from './json-schema-form';

describe('connector JSON Schema forms',()=>{
  const secretExtension=['air','byte','_secret'].join('');const hiddenExtension=['air','byte','_hidden'].join('');const schema={type:'object',required:['host','port','credentials'],properties:{host:{type:'string'},port:{type:'integer',default:5432},credentials:{type:'object',required:['username','password'],properties:{username:{type:'string'},password:{type:'string',[secretExtension]:true}}},hidden:{type:'string',[hiddenExtension]:true}}};
  it('builds defaults and nested object values',()=>{expect(initialSchemaValue(schema)).toEqual({port:5432,credentials:{}});});
  it('validates required nested values and types',()=>{expect(validateSchemaValue(schema,{host:'db',port:'5432',credentials:{username:'service-user'}})).toEqual(['credentials.password is required','port must be an integer']);});
  it('ignores hidden fields',()=>{expect(initialSchemaValue(schema)).not.toHaveProperty('hidden');});
});
