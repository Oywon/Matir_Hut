export const districtGroups = [
  ['ঢাকা', 'ঢাকা', 'ফরিদপুর', 'গাজীপুর', 'গোপালগঞ্জ', 'কিশোরগঞ্জ', 'মাদারীপুর', 'মানিকগঞ্জ', 'মুন্সীগঞ্জ', 'নারায়ণগঞ্জ', 'নরসিংদী', 'রাজবাড়ী', 'শরীয়তপুর', 'টাঙ্গাইল'],
  ['চট্টগ্রাম', 'বান্দরবান', 'ব্রাহ্মণবাড়িয়া', 'চাঁদপুর', 'চট্টগ্রাম', 'কুমিল্লা', 'কক্সবাজার', 'ফেনী', 'খাগড়াছড়ি', 'লক্ষ্মীপুর', 'নোয়াখালী', 'রাঙামাটি'],
  ['রাজশাহী', 'বগুড়া', 'জয়পুরহাট', 'নওগাঁ', 'নাটোর', 'চাঁপাইনবাবগঞ্জ', 'পাবনা', 'রাজশাহী', 'সিরাজগঞ্জ'],
  ['খুলনা', 'বাগেরহাট', 'চুয়াডাঙ্গা', 'যশোর', 'ঝিনাইদহ', 'খুলনা', 'কুষ্টিয়া', 'মাগুরা', 'মেহেরপুর', 'নড়াইল', 'সাতক্ষীরা'],
  ['বরিশাল', 'বরগুনা', 'বরিশাল', 'ভোলা', 'ঝালকাঠি', 'পটুয়াখালী', 'পিরোজপুর'],
  ['রংপুর', 'দিনাজপুর', 'গাইবান্ধা', 'কুড়িগ্রাম', 'লালমনিরহাট', 'নীলফামারী', 'পঞ্চগড়', 'রংপুর', 'ঠাকুরগাঁও'],
  ['ময়মনসিংহ', 'জামালপুর', 'ময়মনসিংহ', 'নেত্রকোণা', 'শেরপুর'],
  ['সিলেট', 'হবিগঞ্জ', 'মৌলভীবাজার', 'সুনামগঞ্জ', 'সিলেট'],
]

const districts = districtGroups.flatMap(([, ...names]) => names)
export const defaultDistrict = 'ফরিদপুর'

export function demoMarketUrl(district?: string) {
  const search = new URLSearchParams({ demo: '1' })
  if (district) search.set('district', district)
  return `/market?${search}`
}

export function demoMarket(district: string | null) {
  const index = districts.indexOf(district ?? '')
  const districtIndex = index >= 0 ? index : districts.indexOf(defaultDistrict)
  const farm = 31 + (districtIndex % 15)
  const wholesale = farm + 5 + (districtIndex % 4)
  const retail = wholesale + 6 + (districtIndex % 5)
  return { district: districts[districtIndex], farm, wholesale, retail, minimum: farm - 2, maximum: farm + 3 }
}
