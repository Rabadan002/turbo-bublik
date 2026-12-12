import sharp from 'sharp'
import {writeFileSync} from 'node:fs'
import {drivers} from '../src/drivers.js'
// The geometry, emblems and palette are original. No reference images.
const entries=drivers.map(({number,color},i)=>{
 const emblem=['M25 25L50 12 75 25 50 38Z','M23 27L50 9 77 27 66 30 50 21 34 30Z','M31 17H69L59 27H49L43 34H31L41 24H23Z','M52 9L29 26H47L41 37 71 19H55L59 9Z','M25 21H40V13H60V21H75V30H60V36H40V30H25Z'][i%5]
 const trim=['#edffff','#ffda54','#071329'][Math.floor(i/5)]
 const flip=i%2?'translate(240 0) scale(-1 1)':''
 const ear=i%3===0?'<path d="M37 99 L15 12 87 49 M154 56 L215 11 199 96" fill="'+color+'" stroke="#06152b" stroke-width="8"/>':i%3===1?'<path d="M20 92L16 39L45 54L81 29H161L208 59L229 42L219 96Z" fill="'+trim+'"/>':'<path d="M70 62L74 17L120 5L167 19L172 69Z" fill="'+trim+'"/>'
 return '<g transform="translate('+i%5*240+' '+Math.floor(i/5)*240+')"><rect width="240" height="240" fill="'+color+'"/><rect width="240" height="240" fill="url(#bg)"/><path d="M-0 201L160 0H212L18 240H0ZM44 240L232 0H240V18L62 240Z" fill="#ffffff" opacity=".14"/><g transform="'+flip+'">'+ear+
 '<path d="M8 240 Q11 198 88 196L153 196Q228 194 232 240" fill="'+color+'" stroke="#091933" stroke-width="9"/><path d="M65 240L89 203H163L187 240Z" fill="#101d32"/>'+
 '<path d="M33 140Q24 35 111 27Q204 19 211 116L198 176L169 209L136 222L92 214L42 173Z" fill="'+color+'" stroke="#06152b" stroke-width="8"/>'+
 '<path d="M40 104Q66 9 166 48Q94 39 52 115Z" fill="white" opacity=".54"/><path d="M40 108Q131 77 213 99L198 158L148 178L58 151Z" fill="url(#glass)" stroke="#071324" stroke-width="9"/>'+
 '<path d="M75 105Q131 84 199 102L177 125L151 126L167 103L108 131L77 121Z" fill="#b3f4ff" opacity=".54"/><path d="M47 148L121 191H176L153 205H109L60 180Z" fill="'+trim+'"/>'+
 '<circle cx="49" cy="142" r="24" fill="#0c1a2e" stroke="'+trim+'" stroke-width="6"/><circle cx="49" cy="142" r="11" fill="'+color+'"/><path d="'+emblem+'" transform="translate(89 38)" fill="'+trim+'"/>'+
 '<path d="M130 186L138 199M146 186L154 199M162 186L170 199" stroke="#13253e" stroke-width="7"/></g><text x="12" y="226" font-size="32" fill="#fff" font-weight="900" font-style="italic" font-family="Arial">'+number+'</text></g>'
}).join('')
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720"><defs><linearGradient id="glass" x2="0" y2="100%"><stop stop-color="#35e4ff"/><stop offset=".43" stop-color="#0b5983"/><stop offset=".56" stop-color="#030a17"/><stop offset="1" stop-color="#144b6a"/></linearGradient><linearGradient id="bg" x2="30%" y2="100%"><stop stop-color="#021333" stop-opacity=".24"/><stop offset="1" stop-color="#081527"/></linearGradient></defs>'+entries+'</svg>'
writeFileSync('assets/road/portraits.webp',await sharp(Buffer.from(svg)).webp({quality:95}).toBuffer())

