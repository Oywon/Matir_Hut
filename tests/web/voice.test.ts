import {it,expect} from 'vitest'
import samples from '../fixtures/bn_numbers.json'
import {intent,parseQuantityPrice} from '../../src/parseVoice'
for (const [raw, expected] of samples) {
  it('parses '+raw,()=>expect(parseQuantityPrice(String(raw))).toEqual(expected))
}
it('limits voice to closed commands and preserves ambiguity',()=>{
  expect(intent('বিক্রি লিখো ৩ টন ২৮ টাকা')).toEqual({command:'sale',values:{kg:3000,price:28,clarify:true}})
  for(const raw of ['approve buyer','delete','নিশ্চিত করুন','বিক্রি লিখো তিন পাঁচ','লট অনুমোদন']) expect(intent(raw)).toBeNull()
})
