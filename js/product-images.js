// Built-in pictures for the Pares Payatas menu. A photo the owner uploads in Paninda is used first.
const PHOTOS = {
  'beef classic pares': 'beef-classic-pares.jpg',
  'beef pata bulalo': 'beef-pata-bulalo.jpg',
  'bagnet': 'bagnet.jpg',
  'beef mami': 'beef-mami-payatas.jpg',
  'sizzling pares': 'sizzling-pares.jpg',
  'sizzling liempo': 'sizzling-liempo.jpg',
  'sizzling pares fried chicken': 'sizzling-pares-fried-chicken.jpg',
  'sizzling hungarian sausage': 'sizzling-hungarian-sausage.jpg',
  'sizzling sisig': 'sizzling-sisig.jpg',
  'pares con lechon': 'pares-con-lechon.jpg',
  'sizzling pork chop': 'sizzling-pork-chop.jpg',
  'sizzling fried chicken': 'sizzling-fried-chicken.jpg',
  'sizzling hotdog': 'sizzling-hotdog.jpg',
  'sizzling burger steak': 'sizzling-burger-steak.jpg',
  'garlic buttered shrimp': 'garlic-buttered-shrimp.jpg',
  'sizzling salmon belly': 'sizzling-salmon-belly.jpg',
  'bangsilog': 'bangsilog.jpg',
  'tapsilog': 'tapsilog.jpg',
  'chicksilog': 'chicksilog.jpg',
  'sizzling kare kare': 'sizzling-kare-kare.jpg',
  'special pancit guisado': 'special-pancit-guisado.jpg',
  'hotsilog': 'hotsilog.jpg',
  'porksilog': 'porksilog.jpg',
  'tosilog': 'tosilog.jpg',
  'beef pares': 'beef-pares.jpg',
  'pares': 'beef-pares.jpg',
  'pares with kanin': 'beef-pares.jpg',
  'pares overload': 'pares-overload.jpg',
  'bulalo': 'bulalo.jpg',
  'pares mami': 'pares-mami.jpg',
  'mami': 'beef-mami.jpg',
  'goto': 'goto.jpg',
  'lugaw': 'lugaw.jpg',
  'kanin': 'kanin.jpg',
  'unli kanin': 'kanin.jpg',
  'sinangag': 'sinangag.jpg',
  'itlog': 'itlog.jpg',
  "tokwa't baboy": 'tokwat-baboy.jpg',
  'chicharon bulaklak': 'chicharon-bulaklak.jpg',
  'lechon kawali': 'lechon-kawali.jpg',
  'bone marrow': 'bone-marrow.jpg',
  'siomai (4 pcs)': 'siomai.jpg',
  'siomai': 'siomai.jpg',
  'lumpiang toge': 'lumpiang-toge.jpg',
  'extra sabaw': 'extra-sabaw.jpg',
  'chili garlic': 'chili-garlic.jpg',
  'softdrink mismo': 'softdrink-mismo.jpg',
  'bottled softdrink': 'bottled-softdrink.jpg',
  'gulaman': 'gulaman.jpg',
  'iced tea': 'iced-tea.jpg',
  'juice': 'juice.jpg',
  'bottled water': 'bottled-water.jpg',
  'takeout container': 'takeout-container.jpg'
};

export function productPhoto(name) {
  const key = String(name || '').trim().toLowerCase();
  const file = PHOTOS[key];
  return file ? 'img/products/' + file : null;
}

export const PRODUCT_PHOTO_FILES = [...new Set(Object.values(PHOTOS).filter(Boolean))];
