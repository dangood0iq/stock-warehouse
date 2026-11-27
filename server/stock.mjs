import { readFileSync } from 'node:fs';
import {networkInterfaces} from 'node:os';
// STOCK · local warehouse server · Node.js 24+
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
function domain(){
function managementCommands(s,me,users,op,d,now,check,str){
 const t=s.tasks.find(x=>x.id===d.id);
 const priority=()=>{const p=d.priority||'Обычный';check(['Обычный','Срочный'].includes(p),'Выберите приоритет');return p};
 const deadline=()=>{const v=String(d.due||'');check(!v||/^([01]\d|2[0-3]):[0-5]\d$/.test(v),'Укажите время в формате ЧЧ:ММ');return v};
 const user=()=>{check(users.some(u=>u.id===d.user&&u.role==='worker'),'Выберите кладовщика');return d.user};
 const audit=(type,object,detail)=>{(s.audit??=[]).push({id:s.nextId,type,object,detail,by:me.id,time:now})};
 check(me.role==='boss'||me.role==='deputy','Только для руководства');
 if(op==='dispatch'){
  check(t&&!t.done,'Редактировать можно только открытое задание');
  const who=user(),p=priority(),due=deadline();
  check(who!==t.user||p!==(t.priority||'Обычный')||due!==t.due,'Параметры задания не изменились');
  const names=id=>users.find(x=>x.id===id)?.name||id;
  audit('Изменено задание',t.title,`${names(t.user)} → ${names(who)} · ${t.due||'без срока'} → ${due||'без срока'} · ${t.priority||'Обычный'} → ${p}`);
  Object.assign(t,{user:who,priority:p,due});
 }else if(op==='cause'){
  const order=s.orders.find(o=>o.id===d.id),r=order?.review;
  check(r?.cause==='Уточняется','Уточнить причину можно только у открытого расхождения');
  check(['Сборка','Приёмка маркетплейса','В пути'].includes(d.cause),'Выберите подтверждённую причину');
  const note=str(d.note,300);
  r.decision={by:me.id,time:now,note,previous:r.cause};r.cause=d.cause;
  audit('Разобрано расхождение',order.ref,d.cause+' · '+note);
 }else if(op==='task'){
  const task={id:s.nextId,title:str(d.title),user:user(),done:false,created:now,detail:String(d.detail||'').slice(0,180),due:deadline(),priority:priority()};
  if(d.pick){
   const p=d.pick,ref=str(p.ref),market=str(p.market);
   check(['WB','Ozon','Яндекс Маркет'].includes(market),'Выберите маркетплейс');
   check(Array.isArray(p.lines)&&p.lines.length>0&&p.lines.length<=300,'Укажите состав сборки');
   const seen=new Set();let store,company;
   const lines=p.lines.map(l=>{const g=s.goods.find(x=>x.id===l.product);check(g&&!seen.has(g.id),'Проверьте позиции поставки');seen.add(g.id);
    check(Number.isSafeInteger(l.qty)&&l.qty>0&&l.qty<=g.qty,'Проверьте доступный остаток по позиции');
    if(store===undefined){store=g.store;company=g.company}check(g.store===store&&g.company===company,'Укажите товары одного магазина и ИП');
    return {product:g.id,qty:l.qty}});
   const matches=o=>o.market===market&&o.ref.toLowerCase()===ref.toLowerCase();
   check(!s.orders.some(o=>matches(o)&&o.store===store&&o.company===company)&&!s.tasks.some(t=>!t.done&&t.pick&&matches(t.pick)&&s.goods.some(g=>g.id===t.pick.lines[0]?.product&&g.store===store&&g.company===company)),'Такая поставка уже существует');
   task.pick={ref,market,lines};task.kind='package';
  }
  s.tasks.push(task);audit('Назначено задание',task.title,users.find(x=>x.id===task.user).name+' · '+task.priority);
 }
}

 const roles={boss:'Руководитель',deputy:'Заместитель',worker:'Кладовщик'};
 const empty=()=>({revision:0,nextId:1,shifts:[],goods:[],orders:[],tasks:[]});
 function check(ok,msg){if(!ok)throw Error(msg)}
 function str(value,max=120){check(typeof value==='string'&&value.trim().length>0&&value.trim().length<=max,'Проверьте текст в поле');return value.trim()}
 function count(v,min=0){check(Number.isSafeInteger(v)&&v>=min&&v<=10000000,'Введите целое количество от '+min+' до 10 000 000');return v}
 function act(s,me,users,request,now=new Date().toISOString()){
  const {op,data:d}=request;
  check(request.revision===s.revision,'Данные обновились. Проверьте запись и повторите действие.');
  const manager=me.role==='boss'||me.role==='deputy';
  const active=s.shifts.find(x=>x.user===me.id&&!x.end);
  const id=s.nextId;
  if(op==='start'){check(me.role==='worker'&&!active,'Смена уже открыта или роль не подходит');s.shifts.push({id,user:me.id,start:now,end:null})}
  else if(op==='stop'){check(active,'Нет открытой смены');active.end=now}
  else if(op==='product'){check(manager,'Только для руководства');s.goods.push({id,name:str(d.name),store:str(d.store),company:str(d.company),barcode:String(d.barcode||'').trim().slice(0,80),qty:count(d.qty)})}
  else if(op==='ticketstate'){
   const first=(s.messages||[]).find(m=>(m.thread||('old-'+[m.from,m.to].sort().join('-')))===String(d.thread));
   check(first&&(first.to===me.id||first.from===me.id),'Обращение недоступно');
   check(typeof d.closed==='boolean'&&!!first.closed!==d.closed,'Статус уже изменился');first.closed=d.closed;first.changedBy=me.id;first.changedAt=now;
  }
  else if(op==='ticket'||op==='reply'){
   const msgs=s.messages??=[];let to,thread,subject='';
   if(op==='ticket'){check(me.role==='worker'&&users.some(u=>u.id===d.to&&u.role!=='worker'),'Выберите руководителя');to=d.to;thread=String(id);subject=str(d.subject,100)}
   else{thread=String(d.thread);const first=msgs.find(m=>(m.thread||('old-'+[m.from,m.to].sort().join('-')))===thread);check(first&&(first.from===me.id||first.to===me.id),'Обращение недоступно');check(!first.closed,'Сначала откройте обращение снова');to=first.from===me.id?first.to:first.from}
   msgs.push({id,thread,subject,from:me.id,to,text:str(d.text,1500),time:now})
  }
  else if(op==='money'){check(manager,'Только для руководства');const cents=Math.round(Number(d.amount)*100),date=String(d.date);check(['Доход','Расход'].includes(d.kind)&&Number.isSafeInteger(cents)&&cents>0&&cents<=1e10,'Проверьте сумму');check(/^\d{4}-\d{2}-\d{2}$/.test(date)&&new Date(date+'T00:00:00Z').toJSON()?.slice(0,10)===date,'Проверьте дату');(s.finance??=[]).push({id,date,cents,kind:d.kind,memo:str(d.memo,160),category:str(d.category||"Прочее",60),by:me.id})}
  else if(op==='restock'){check(manager,'Только для руководства');const g=s.goods.find(x=>x.id===d.product);check(g,'Выберите товар');g.qty+=count(d.qty,1)}
  else if(['task','dispatch','cause'].includes(op)){managementCommands(s,me,users,op,d,now,check,str)}
  else if(op==='finish'){const t=s.tasks.find(x=>x.id===d.id);check(active&&t&&t.user===me.id&&!t.done,'Задание недоступно');check(!t.pick,'Сначала подтвердите состав поставки');t.done=true;t.finished=now;t.shift=active.id}
  else if(op==='problem'){
   const t=s.tasks.find(x=>x.id===d.id);check(active&&t&&t.user===me.id&&!t.done,'Выберите открытое задание своей смены');
   (s.issues??=[]).push({id,task:t.id,title:t.title,user:me.id,text:str(d.text,300),created:now,closed:null});
  }else if(op==='resolve'){
   const issue=(s.issues||[]).find(x=>x.id===d.id);check(manager&&issue&&!issue.closed,'Вопрос уже закрыт или недоступен');issue.closed=now;issue.by=me.id;
  }else if(op==='ship'){
   check(active,'Сначала откройте смену');
   const market=str(d.market),ref=str(d.ref), store=str(d.store), company=str(d.company);
   check(['WB','Ozon','Яндекс Маркет'].includes(market),'Выберите маркетплейс');
   check(!s.orders.some(o=>o.ref.toLowerCase()===ref.toLowerCase()&&o.market===market&&o.store===store&&o.company===company),'Поставка с этим номером уже есть');
   check(Array.isArray(d.lines)&&d.lines.length>0&&d.lines.length<=300,'Добавьте позиции');
   const seen=new Set();
   const lines=d.lines.map(l=>{const g=s.goods.find(x=>x.id===l.product),qty=count(l.qty,1);
    check(g&&g.store===store&&g.company===company&&!seen.has(g.id),'Проверьте магазин, ИП и повторяющиеся позиции');
    check(qty<=g.qty,'Недостаточный остаток: '+g.name);seen.add(g.id);return {product:g.id,name:g.name,qty}});
   if(d.taskId!=null){const t=s.tasks.find(x=>x.id===d.taskId);check(t&&!t.done&&t.user===me.id&&active,'Задание больше недоступно');check(t.pick&&t.pick.market===market&&t.pick.ref===ref,'Проверьте номер и маркетплейс задания');check(t.pick.lines.length===lines.length&&t.pick.lines.every(p=>lines.some(l=>l.product===p.product&&l.qty===p.qty)),'Состав должен соответствовать заданию');t.done=true;t.finished=now;t.shift=active.id}
   for(const l of lines)s.goods.find(x=>x.id===l.product).qty-=l.qty;
   s.orders.push({id,market,ref,store,company,lines,user:me.id,shift:active.id,created:now,review:null});
  }else if(op==='review'){
   check(manager,'Только для руководства');const o=s.orders.find(x=>x.id===d.id);check(o&&!o.review,'Поставка уже проверена или отсутствует');
   check(Array.isArray(d.actual)&&d.actual.length===o.lines.length,'Введите факт по всем позициям');
   const actual=d.actual.map(v=>count(v));const diff=actual.some((q,i)=>q!==o.lines[i].qty);
   const cause=diff?str(d.cause):'';check(!diff||['Сборка','Приёмка маркетплейса','В пути','Уточняется'].includes(cause),'Укажите причину');
   const comment=String(d.comment||'').trim();check(comment.length<=500,'Комментарий до 500 символов');
   o.review={actual,cause,comment,by:me.id,time:now};
  }else throw Error('Неизвестное действие');
  s.nextId++;s.revision++;
 }
 function monthKey(t){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit'}).format(new Date(t))}
 function stats(s,users,month){
  return users.filter(x=>x.role==='worker').map(u=>{
   const shifts=s.shifts.filter(x=>x.user===u.id&&x.end&&monthKey(x.start)===month),ids=new Set(shifts.map(x=>x.id));
   const orders=s.orders.filter(o=>ids.has(o.shift)),checked=orders.filter(o=>o.review);
   let units=0,missing=0,extra=0;
   for(const o of checked)o.lines.forEach((l,i)=>{units+=l.qty;if(o.review.cause==='Сборка'){missing+=Math.max(0,l.qty-o.review.actual[i]);extra+=Math.max(0,o.review.actual[i]-l.qty)}});
   return {name:u.name,shifts:shifts.length,count:orders.length,rate:shifts.length?orders.length/shifts.length:0,checked:checked.length,units,missing,extra};
  }).sort((a,b)=>b.rate-a.rate||a.name.localeCompare(b.name,'ru'));
 }
 function view(s,me,users){const messages=(s.messages||[]).filter(m=>m.from===me.id||m.to===me.id);if(me.role!=='worker')return {...s,messages};return {...s,messages,finance:[],audit:[],issues:(s.issues||[]).filter(x=>x.user===me.id),orders:s.orders.filter(x=>x.user===me.id),tasks:s.tasks.filter(x=>x.user===me.id),shifts:s.shifts.filter(x=>x.user===me.id)}}
 return {empty,act,view,stats,roles,monthKey};
}
const PAGE = readFileSync(new URL('./ui.html', import.meta.url), 'utf8');
const lib=domain();
const db=new DatabaseSync(fileURLToPath(new URL('./stock-presentation.sqlite',import.meta.url)));
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS warehouse (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS staff (id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY,staff TEXT NOT NULL,expires INTEGER NOT NULL);");
db.prepare('INSERT OR IGNORE INTO warehouse VALUES(1,?)').run(JSON.stringify(lib.empty()));
const allUsers=()=>db.prepare('SELECT id,name,role FROM staff ORDER BY name').all();
const snapshot=()=>JSON.parse(db.prepare('SELECT payload FROM warehouse WHERE id=1').get().payload);
const digest=t=>createHash('sha256').update(t).digest('hex');
function demoData(lib){
 const key='stock-demo-white-blue-v2';
 const users=[{id:'pavel',name:'Павел Орлов',role:'boss'},{id:'mira',name:'Мира Соколова',role:'worker'},{id:'lena',name:'Елена Белова',role:'deputy'},{id:'anton',name:'Антон Лебедев',role:'worker'},{id:'daria',name:'Дарья Волкова',role:'worker'},{id:'ivan',name:'Иван Петров',role:'worker'}];
 function initial(){
  const s=lib.empty(), end=new Date(),morning=new Date(end);morning.setHours(0,0,0,0);
  const at=n=>new Date(end.getTime()-n*60000).toISOString(),dayStart=morning.toISOString();
  const seed=(id,op,data,now=dayStart)=>lib.act(s,users.find(u=>u.id===id),users,{op,data,revision:s.revision},now);
  const goods=[['Перчатки зимние','GL-001',12],['Гирлянда LED','LED-004',18],['Термокружка 450 мл','TM-006',12],['Органайзер для кухни','OR-012',642],['Набор полотенец','TW-008',1280],['Контейнер с крышкой','BX-013',1580],['Шоппер хлопковый','SH-021',1040],['Щётка для одежды','BR-003',980],['Коврик силиконовый','MT-005',918]];
  goods.forEach(([name,sku,qty])=>{seed('pavel','product',{name,store:'Север',company:'ИП Орлов',qty,barcode:'460001'+sku.slice(-3)});s.goods.at(-1).sku=sku});
  seed('mira','start',{},at(1500));seed('mira','ship',{market:'Ozon',ref:'OZ-2051',store:'Север',company:'ИП Орлов',lines:[{product:4,qty:35}]},at(1490));seed('mira','stop',{},at(1460));
  function sample(id,days,ref,market,qty,actual,cause){
   const start=at(days*1440);seed(id,'start',{},start);
   seed(id,'ship',{market,ref,store:'Север',company:'ИП Орлов',lines:[{product:6,qty}]},at(days*1440-10));
   if(actual!=null)seed('pavel','review',{id:s.orders.at(-1).id,actual:[actual],cause,comment:cause==='Уточняется'?'Запрошен акт приёмки':''},at(days*1440-45));
   seed(id,'stop',{},at(days*1440-60));
  }
  sample('anton',2,'WB-1041','WB',150,148,'Уточняется');
  sample('daria',3,'OZ-2048','Ozon',96,96,'');
  sample('mira',4,'YM-310','Яндекс Маркет',70,69,'Сборка');
  sample('anton',31,'WB-1010','WB',80,80,'');
  for(const id of ['mira','anton','daria','ivan'])seed(id,'start',{},dayStart);
  function task(user,title,detail,due,kind,extra={}){seed('pavel','task',{user,title,detail,due});Object.assign(s.tasks.at(-1),{kind,...extra});return s.tasks.at(-1)}
  const done=task('mira','Проверить зону сборки','Стеллажи А-01 и А-02','09:30','scan');seed('mira','finish',{id:done.id});
  task('mira','Собрать поставку WB','Казань · 3 позиции · 240 шт.','14:00','package',{pick:{market:'WB',ref:'WB-1048',lines:[{product:4,qty:80},{product:5,qty:100},{product:6,qty:60}]}});
  task('mira','Распаковать товар из Китая','12 коробок · стеллаж B','15:30','truck');
  task('mira','Собрать поставку Ozon','Москва · 2 позиции · 180 шт.','17:00','package',{pick:{market:'Ozon',ref:'OZ-2052',lines:[{product:7,qty:105},{product:8,qty:75}]}});
  task('mira','Пересчитать остатки','Перчатки · стеллаж А-04','18:00','scan');
  task('anton','Принять коробки из Китая','Зона приёмки · партия CN-72','16:00','truck');
  let t=task('ivan','Сверить остаток термокружек','Стеллаж А-05','15:00','scan');seed('ivan','problem',{id:t.id,text:'На полке 12 термокружек. Нужен пересчёт запаса в зоне приёмки.'});
  s.incoming=[{ref:'CN-72',place:'Шанхай',qty:3200,detail:'Контейнеры и органайзеры'},{ref:'CN-73',place:'Иу',qty:1500,detail:'Текстиль и аксессуары'}];
  return s;
 }
const state=initial();if(!state.finance){const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});state.finance=[{id:-1,date,kind:'Доход',cents:18600000,memo:'Пример · выплаты маркетплейсов'},{id:-2,date,kind:'Расход',cents:9200000,memo:'Пример · закупка товара'},{id:-3,date,kind:'Расход',cents:1850000,memo:'Пример · логистика'}]}return {users,state}}
const args=process.argv.slice(2);
if(args[0]==='show'){
 db.exec('BEGIN IMMEDIATE');
 try{
 if(!allUsers().length&&snapshot().revision===0){
 const {users,state}=demoData(lib);
 for(const u of users){const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO staff VALUES(?,?,?,?,?)').run(u.id,u.name,u.role,salt,scryptSync('stock2026',salt,32).toString('hex'))}
 db.prepare('UPDATE warehouse SET payload=? WHERE id=1').run(JSON.stringify(state));
 }db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
 args[0]='serve';process.env.STOCK_HOST=process.env.STOCK_HOST||'127.0.0.1';
 console.log('Учебные кабинеты: pavel (руководитель), mira (кладовщик). Пароль: stock2026');
 for(const list of Object.values(networkInterfaces()))for(const ip of list||[])if(ip.family==='IPv4'&&!ip.internal)console.log('Телефон в той же сети: http://'+ip.address+':'+(process.env.STOCK_PORT||8080));
}
if(args[0]==='add'){
 const [,role,id,name]=args;
 if(!Object.hasOwn(lib.roles,role)||!id||!/^[a-z0-9_-]{1,40}$/i.test(id)||!name?.trim()||name.length>100)throw Error('node stock.mjs add worker mira "Мира" · роли: boss, deputy, worker');
 if(db.prepare('SELECT id FROM staff WHERE id=?').get(id))throw Error('Логин занят');
 const pass=randomBytes(14).toString('base64url'),salt=randomBytes(16).toString('hex');
 db.prepare('INSERT INTO staff VALUES(?,?,?,?,?)').run(id,name.trim(),role,salt,scryptSync(pass,salt,32).toString('hex'));
 console.log('Логин: '+id+'\nПароль: '+pass);
}else if(!args.length||args[0]==='serve'){
 const host=process.env.STOCK_HOST||'127.0.0.1',port=Number(process.env.STOCK_PORT||8080);
 const getUser=token=>db.prepare('SELECT s.id,s.name,s.role FROM staff s JOIN sessions t ON s.id=t.staff WHERE t.hash=? AND t.expires>?').get(digest(token),Date.now());
 const failures=new Map();
 function fail(status,message){throw Object.assign(new Error(message),{status})}
 async function body(req){
  if(!req.headers['content-type']?.startsWith('application/json'))fail(415,'Ожидается JSON');
  const parts=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>128*1024)fail(413,'Слишком большой запрос');parts.push(chunk)}
  try{const data=JSON.parse(Buffer.concat(parts).toString());if(!data||Array.isArray(data)||typeof data!=='object')throw Error();return data}catch{fail(400,'Проверьте формат запроса')}
 }
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
  function json(status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
  try{
   if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(PAGE);return}
   const token=(req.headers.cookie||'').match(/(?:^|;\s*)stock_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
   if(req.method==='GET'&&req.url==='/api/state'){
    const me=getUser(token);if(!me){json(200,{me:null});return}
    const users=allUsers(),state=lib.view(snapshot(),me,users);json(200,{me,state,users:me.role==='worker'?users.filter(u=>u.id===me.id||u.role!=='worker'):users});return
   }
   if(req.method!=='POST')fail(404,'Адрес не найден');
   if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403,'Откройте форму в приложении');
   const d=await body(req);
   if(req.url==='/api/login'){
    const key=req.socket.remoteAddress||'',now=Date.now();
    for(const [k,f] of failures)if(f.until<=now)failures.delete(k);
    if((failures.get(key)?.count||0)>=25)fail(429,'Повторите вход через пять минут');
    const u=typeof d.login==='string'&&db.prepare('SELECT * FROM staff WHERE id=?').get(d.login);
    const supplied=typeof d.password==='string'&&d.password.length<=200?d.password:'';
    const good=timingSafeEqual(scryptSync(supplied,u?.salt||'empty-account',32),u?Buffer.from(u.hash,'hex'):Buffer.alloc(32));
    if(!u||!good){const f=failures.get(key)||{count:0,until:now+300000};f.count++;failures.set(key,f);fail(401,'Проверьте логин и пароль')}
    failures.delete(key);const next=randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(now,digest(token));
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(next),u.id,now+12*3600000);
    res.setHeader('Set-Cookie','stock_session='+next+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200'+(process.env.STOCK_HTTPS==='1'?'; Secure':''));
    json(200,{ok:true});return
   }
   if(req.url==='/api/logout'){db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(token));res.setHeader('Set-Cookie','stock_session=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/');json(200,{ok:true});return}
   const me=getUser(token);if(!me)fail(401,'Войдите в кабинет');
   if(req.url!=='/api/act')fail(404,'Адрес не найден');
   db.exec('BEGIN IMMEDIATE');
   try{const s=snapshot();if(s.revision!==d.revision)fail(409,'Склад обновился. Проверьте остаток и повторите действие.');
    try{lib.act(s,me,allUsers(),d)}catch(err){fail(400,err.message)}
    db.prepare('UPDATE warehouse SET payload=? WHERE id=1').run(JSON.stringify(s));db.exec('COMMIT')
   }catch(err){db.exec('ROLLBACK');throw err}
   json(200,{ok:true})
  }catch(err){if(!err.status)console.error(err);if(!res.headersSent)json(err.status||500,{error:err.status?err.message:'Не удалось обработать запрос'})}
 });
 server.listen(port,host,()=>console.log('STOCK: http://'+host+':'+port+' · Ctrl+C для остановки'));
}else{console.error('Команды: add либо serve');process.exitCode=1}

