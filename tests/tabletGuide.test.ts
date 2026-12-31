import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTabletGuide, TABLET_GUIDE_PROMPT } from '../src/modules/tablet-assist/guide.ts';
const valid={image:Buffer.from([255,216,255,224,255,217]).toString('base64'),mimeType:'image/jpeg',question:'Où est le menu ?',consent:true};
test('analyse une capture explicitement autorisée',()=>assert.deepEqual(validateTabletGuide(valid),valid));
test('refuse sans consentement',()=>assert.equal(validateTabletGuide({...valid,consent:false}),null));
test('refuse un autre format, ou une signature incomplète',()=>{assert.equal(validateTabletGuide({...valid,mimeType:'image/png'}),null);assert.equal(validateTabletGuide({...valid,image:Buffer.from([255,216,255,224]).toString('base64')}),null)});
test('refuse une image trop grande ou question trop longue',()=>{assert.equal(validateTabletGuide({...valid,image:'A'.repeat(400004)}),null);assert.equal(validateTabletGuide({...valid,question:'a'.repeat(301)}),null)});
test('instruction fixe : pas de commande ni d’actionneur',()=>assert.match(TABLET_GUIDE_PROMPT,/commande exécutable/));
