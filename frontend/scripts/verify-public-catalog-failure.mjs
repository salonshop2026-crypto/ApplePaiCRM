import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
let services=[],products=[],catalogError=null,checks=0;
function load(file){
  const exports={};
  const code=ts.transpileModule(fs.readFileSync(new URL('../src/public-ui/pages/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2020}}).outputText;
  const mocks={
    '../data':{productImg:id=>'https://example.test/'+id,inr:n=>'₹'+n},
    'react-router-dom':{Link:({to,children,...props})=>React.createElement('a',{...props,href:to},children),useNavigate:()=>()=>{},useParams:()=>({id:'RFG26QYTYM'})},
    '@/contexts/HeroBannersContext':{useHeroBanners:()=>({activeBanners:[{id:'test',src:'test.jpg'}]})},
    '@/contexts/HomepageContentContext':{useHomepageContent:()=>({director:{},activePromotionalBanners:[],activeSalonSpaces:[],activeShopsCount:0})},
    '@/contexts/ServicesContext':{
      useServices:()=>({services,catalogError}),
      serviceImageForGender:(service,gender)=>service.genderApplicable==='Unisex'
        ? (gender==='Men'?(service.imageUrlMen||service.imageUrl||''):(service.imageUrlWomen||''))
        : (service.imageUrl||''),
    },
    '@/contexts/StoreContext':{useStore:()=>({products,orders:[]})},
    '@/contexts/CartContext':{useCart:()=>({addToCart:()=>{throw Error('Unexpected cart write');},setIsCartOpen:()=>{}})},
    '@/services/cloudinaryUrl':{optimizedSalonImageUrl:value=>value},
    '@/hooks/useSiteImages':{useSiteImages:()=>({})},
    '@/hooks/useHomepageLocations':{useHomepageLocations:()=>({mainShopMapUrl:'',branches:[],isLoading:false,refresh:async()=>{}})},
    '@/config/publicSalon':{
      PUBLIC_SALON_MAP_URL:'https://maps.example.test/ApplePai',
      PUBLIC_HERO_RECOVERY:[],
      PUBLIC_PROMOTION_RECOVERY:[],
      PUBLIC_SALON_SPACES_RECOVERY:[],
    },
    '@/components/ui/dialog':new Proxy({},{get:()=>()=>null}),
    '../components/ProductCard':{ProductCard:({p})=>React.createElement('article',null,p.name)},
  };
  new Function('exports','require',code)(exports,name=>mocks[name]||require(name));
  return exports;
}
const Home=load('HomePage.tsx').HomePage,Detail=load('ProductDetailPage.tsx').ProductDetailPage;
function render(Component){return renderToStaticMarkup(React.createElement(Component));}
let html=render(Home);
assert.ok(html.includes('No services are currently available'));checks++;
assert.ok(html.includes('Products are currently unavailable'));checks++;
assert.ok(!html.includes('srv-haircut-men-dry')&&!html.includes('Chroma Absolu'));checks++;
catalogError='Catalog unavailable';html=render(Home);assert.ok(html.includes('Services are temporarily unavailable'));checks++;
catalogError=null;services=[{id:'real-service',name:'Saved branch haircut',price:230,duration:30,category:'Hair',genderApplicable:'Men'}];products=[{id:'real-product',name:'Saved branch shampoo',price:100,stock:2,status:'active'}];
html=render(Home);assert.ok(html.includes('Saved branch haircut')&&html.includes('230'));checks++;
assert.ok(html.includes('Saved branch shampoo')&&!html.includes('Chroma Absolu'));checks++;
html=render(Detail);assert.ok(!html.includes('Chroma Absolu')&&!html.includes('Add to Bag'));checks++;
products=[{id:'RFG26QYTYM',name:'Draft product',price:100,stock:2,status:'draft'}];html=render(Detail);assert.ok(!html.includes('Draft product'));checks++;
const account=fs.readFileSync(new URL('../src/public-ui/pages/AccountPage.tsx',import.meta.url),'utf8');assert.ok(!account.includes('staticProducts'));checks++;
const servicesPage=fs.readFileSync(new URL('../src/public-ui/pages/ServicesPage.tsx',import.meta.url),'utf8');assert.ok(!servicesPage.includes('INITIAL_SALON_SERVICES'));checks++;
console.log('Public catalog failure checks passed:',checks);
