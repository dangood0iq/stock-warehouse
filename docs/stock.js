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
function warehouseUI({s,me,users,manager,active,tab,e,num,when,field,input,form,opt,submit,button,empty,lib}){
 const icons={warehouse:'⌂',package:'◇',truck:'⇥','circle-help':'?',users:'◎',clipboard:'☷',clock:'◷',plus:'+',check:'✓',scan:'⌗',layers:'▱',history:'◴',chart:'▥',alert:'!',list:'☷',box:'⬡',calendar:'▦',flag:'⚑',user:'○','map-pin':'⌖'};
 const icon=(n)=>`<span class="ico" aria-hidden="true"><i data-lucide="${n==='scan'?'scan-line':n==='alert'?'triangle-alert':n==='chart'?'chart-column':n==='clipboard'?'clipboard-list':n}"></i><em>${icons[n]||'•'}</em></span>`;
 const action=(text,a,n='plus',primary=false)=>`<button type="button" class="${primary?'primary':'soft'}" data-action="${a}">${icon(n)}${text}</button>`;
 const link=(txt,t)=>`<button class="textlink" type="button" data-tab="${t}">${txt}</button>`;
 const go=(txt,t,n)=>`<button type="button" class="outline" data-tab="${t}">${icon(n)}${txt}</button>`;
 const badge=(txt,style='blue')=>`<span class="pill ${style}">${e(txt)}</span>`;
 const initials=n=>n.split(' ').map(x=>x[0]).slice(0,2).join('');
 const name=id=>users.find(x=>x.id===id)?.name||id;
 const who=(u,i)=>`<span class="avatar tone${i%4}">${e(initials(u.name))}</span>`;
 const short=(n)=>({package:'Сборка',truck:'Приёмка',scan:'Проверка'})[n]||'Задание';
 const unit=(n,a,b,c)=>n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&!(n%100>=12&&n%100<=14)?b:c;
 const workers=users.filter(x=>x.role==='worker'),issues=s.issues||[],opened=s.shifts.filter(x=>!x.end),pending=s.tasks.filter(t=>!t.done).sort((a,b)=>Number(b.priority==='Срочный')-Number(a.priority==='Срочный')||(a.due||'99').localeCompare(b.due||'99')||a.id-b.id),low=s.goods.filter(g=>g.qty<=20).sort((a,b)=>a.qty-b.qty);
 const day=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'}),today=day(new Date()),todayTasks=s.tasks.filter(t=>day(t.created)===today);
 const stamp=new Date().toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Moscow'});
 const head=(label,right='')=>`<div class="cardhead"><h2>${label}</h2>${right}</div>`;
 const key=(v,k)=>`<div class="key"><strong>${v}</strong><span>${k}</span></div>`;
 const cap=(v)=>`<div class="cap">${v}</div>`;
 const scene=`<div class="blueprint" aria-hidden="true"><div class="rack"><div>${'<b></b>'.repeat(5)}</div><div>${'<b></b>'.repeat(4)}</div><div>${'<b></b>'.repeat(5)}</div></div><div class="rack smallrack"><div>${'<b></b>'.repeat(3)}</div><div>${'<b></b>'.repeat(3)}</div></div><span class="floor"></span></div>`;
 const taskRow=(t,showWorker=false)=>`<div class="taskrow"><span class="sym">${icon(t.kind||'clipboard')}</span><div class="grow"><b>${e(t.title)}</b><small>${e(t.detail||short(t.kind))}${showWorker?' · '+e(name(t.user)):''}</small></div><span class="due">${t.done?'✓ Готово':e(t.due||'Сегодня')}</span></div>`;
 const note=(t)=>`<details class="problem"><summary>${icon('alert')}Сообщить о проблеме</summary>${form('problem',`<input type="hidden" name="id" value="${t.id}">`+field('Что мешает выполнить задание?','<textarea name="text" required maxlength="300" placeholder="Например, не хватает товара на полке"></textarea>')+submit('Отправить руководителю'))}</details>`;
 const finish=t=>t.pick?`<details class="checkpick"><summary>${icon('check')}Завершить сборку</summary><div class="picksummary">${t.pick.lines.map(l=>`<div><span>${e(s.goods.find(g=>g.id===l.product)?.name||'Товар')}</span><b>${num(l.qty)} шт.</b></div>`).join('')}</div>${action('Подтвердить поставку '+e(t.pick.ref),'pick-'+t.id,'check',true)}</details>`:action('Завершить задание','finish-'+t.id,'check',true);
 const current=t=>`<section class="current">${cap('Текущее задание')}<div class="currenttitle"><h2>${e(t.title)}</h2>${badge(t.due?'До '+t.due:'Сегодня')}</div><p>${e(t.detail||short(t.kind))}</p>${active?`<div class="currentacts">${finish(t)}${note(t)}</div>`:empty('Открой смену, чтобы приступить к заданию.')}</section>`;
 const taskform=()=>`<details class="newtask"><summary>${icon('plus')}Создать задание</summary>${form('task',field('Название',input('title','Например, собрать поставку WB'))+field('Детали','<input name="detail" maxlength="180" placeholder="Город, количество или стеллаж">')+field('Срок','<input name="due" type="time">')+field('Исполнитель',`<select name="user" required>${workers.map(u=>opt(u.id,u.name)).join('')}</select>`)+submit('Назначить задание'))}</details>`;
 const employees=()=>workers.map((u,i)=>{const open=opened.some(x=>x.user===u.id),t=pending.find(x=>x.user===u.id),problem=issues.some(x=>!x.closed&&x.user===u.id);return `<div class="personrow">${who(u,i)}<div class="grow"><b>${e(u.name)}</b><small>${e(open?(t?.title||'Готов принять задание'):'Смена закрыта')}</small></div>${badge(problem?'Нужна помощь':!open?'Вне смены':t?'В работе':'Свободен',problem?'amber':open&&t?'blue':'gray')}</div>`}).join('')||empty('Кладовщиков пока нет.');
 const title=(a,b)=>`<header class="plain"><h1>${a}</h1><p>${b}</p></header>`;
 const todayDone=todayTasks.filter(t=>t.done).length,progress=Math.round(100*todayDone/(todayTasks.length||1));
 if(tab==='tasks')return title(manager?'Задания склада':'Мои задания',manager?'Распределение работы по сотрудникам':'Очередь и выполненные задания')+(manager?`<section>${taskform()}</section>`:'')+`<section>${head('В очереди',badge(String(pending.length)))}${pending.map(t=>taskRow(t,manager)+(manager?'':active?note(t):empty('Чтобы сообщить о проблеме, открой смену.'))).join('')||empty('Очередь пуста.')}</section><section>${head('Выполнено')}${s.tasks.filter(t=>t.done).map(t=>taskRow(t,manager)).join('')||empty('Выполненных заданий пока нет.')}</section>`;
 if(tab==='issues')return title('Вопросы по заданиям','Сообщения кладовщиков руководителю')+`<section>${issues.slice().reverse().map(x=>`<article class="issue"><div class="cardhead"><h3>${e(x.title)}</h3>${badge(x.closed?'Решено':'Открыт',x.closed?'gray':'amber')}</div><p>${e(x.text)}</p><small>${e(name(x.user))} · ${when(x.created)}</small>${manager&&!x.closed?action('Отметить решённым','resolve-'+x.id,'check'):''}</article>`).join('')||empty('Открытых вопросов пока нет.')}</section>`;
 if(tab==='incoming')return title('В пути из Китая','Ожидаемые приходы на склад')+`<section>${(s.incoming||[]).map(x=>`<div class="taskrow"><span class="sym">${icon('truck')}</span><div class="grow"><b>${e(x.ref)} · ${e(x.place)}</b><small>${e(x.detail)}</small></div><strong>${num(x.qty)} шт.</strong></div>`).join('')||empty('Ожидаемых приходов пока нет.')}</section>`;
 if(tab==='history'){let ev=[...s.shifts.flatMap(x=>[{t:x.start,title:'Смена открыта',d:name(x.user)},...(x.end?[{t:x.end,title:'Смена закрыта',d:name(x.user)}]:[])]),...s.orders.flatMap(x=>[{t:x.created,title:'Собрана поставка '+x.ref,d:name(x.user)},...(x.review?[{t:x.review.time,title:'Приёмка '+x.ref,d:x.review.cause||'Без расхождений'}]:[])]),...s.tasks.filter(x=>x.finished).map(x=>({t:x.finished,title:x.title,d:'Задание выполнено'}))];return title('История смен','Сборки, приёмки и выполненные задания')+`<section>${ev.sort((a,b)=>b.t.localeCompare(a.t)).map(x=>`<div class="taskrow"><span class="sym">${icon('history')}</span><div class="grow"><b>${e(x.title)}</b><small>${e(x.d)}</small></div><small>${when(x.t)}</small></div>`).join('')||empty('История пока пуста.')}</section>`}
 if(tab!=='home')return '';
 if(!manager){const done=active?s.tasks.filter(t=>t.shift===active.id&&t.done).length:0;
 return `<header class="shift-banner"><div>${cap('Рабочее место кладовщика')}<h1>Моя смена</h1><p>${e(me.name)} · ${e(stamp)}</p></div>${scene}</header><div class="workerlinks"><button data-tab="tasks">▤ Мои задания</button><button data-tab="orders">▦ Поставки</button><button data-tab="chat">✉ Обращения</button><button data-tab="pay">₽ Мой заработок</button></div><section class="shiftinfo"><div>${badge(active?'На смене':'Смена закрыта',active?'blue':'gray')}<h2>${active?'Выполнено заданий':'Начало смены'}</h2><div class="numline">${active?`<strong>${done}</strong><small>за эту смену</small>`:''}</div></div>${active?action('Закрыть смену','stop','clock'):action('Открыть смену','start','clock',true)}</section>${pending[0]?current(pending[0]):`<section>${head('Текущее задание')}${empty('Все задания выполнены.')}</section>`}<section>${head('Очередь заданий',badge(String(Math.max(0,pending.length-1)),'gray'))}${pending.slice(1).map(t=>taskRow(t)).join('')||empty('Следующих заданий пока нет.')}</section><div class="quick">${active?action('Записать другую поставку','newShip','package'):''}${go('История смен','history','history')}${go('Мои итоги','stats','chart')}</div>`;
 }
 const metric=(label,value,suffix,tab,n)=>`<button type="button" class="metric" data-tab="${tab}"><span class="mt"><span class="sym">${icon(n)}</span>${label}</span><strong>${num(value)} <small>${suffix}</small></strong></button>`;
 return `<header class="dash-banner"><div>${cap('Панель управления')}<h1>Обзор склада</h1><p>Склад № 1 <span> / </span> ${e(stamp)}</p></div>${scene}</header>
 <div class="metrics">${metric('На складе',s.goods.reduce((a,g)=>a+g.qty,0),'шт.','goods','package')}${metric('Активные задания',pending.length,'','tasks','clipboard')}${metric('В пути из Китая',(s.incoming||[]).reduce((a,x)=>a+x.qty,0),'шт.','incoming','truck')}${metric('Открытые вопросы',issues.filter(x=>!x.closed).length,'','issues','circle-help')}</div>
 <div class="dashgrid"><div class="column"><section>${head('Работа склада',link('Все задания','tasks'))}<div class="progressTitle"><span>Задания на сегодня</span><strong>${todayDone} из ${todayTasks.length}</strong></div><div class="progress" aria-label="Выполнено ${progress}%"><i style="width:${progress}%"></i></div><div class="legend"><span>Выполнено ${todayDone}</span><span>Осталось ${todayTasks.length-todayDone}</span></div>${taskform()}</section><section>${head('Ближайшие задания')}${pending.slice().sort((a,b)=>(a.due||'99').localeCompare(b.due||'99')).slice(0,3).map(t=>taskRow(t,true)).join('')||empty('Очередь пуста.')}</section></div><div class="column"><section>${head('Загрузка сотрудников',badge(opened.length+' на смене'))}${employees()}</section><section>${head('Низкий остаток',link('Все товары','goods'))}${low.slice(0,3).map(g=>`<div class="stockrow"><div><b>${e(g.name)}</b><small>${e(g.sku||'ID '+g.id)} · ${e(g.store)}</small></div><strong>${num(g.qty)} шт.</strong></div>`).join('')||empty('Товаров с остатком до 20 шт. нет.')}</section></div></div>`;
}
function managerDesk({tab,s,users,me,lib,filters,selected,e,num,when,field,input,submit,form}){
 const workers=users.filter(u=>u.role==='worker'),name=id=>users.find(u=>u.id===id)?.name||id;
 const current=s.shifts.filter(x=>!x.end), tasks=[...s.tasks].sort((a,b)=>Number(a.done)-Number(b.done)||Number(b.priority==='Срочный')-Number(a.priority==='Срочный')||(a.due||'99').localeCompare(b.due||'99')||a.id-b.id);
 const pending=tasks.filter(x=>!x.done),orders=[...s.orders].sort((a,b)=>b.created.localeCompare(a.created)||b.id-a.id);
 const delta=o=>o.lines.reduce((a,l,i)=>{const n=o.review?o.review.actual[i]-l.qty:0;a.missing+=Math.max(0,-n);a.extra+=Math.max(0,n);return a},{missing:0,extra:0});
 const status=o=>!o.review?'Ждёт приёмки':o.review.cause==='Уточняется'?'На разборе':o.review.cause?'Разобрано':'Без расхождений';
 const f=filters[tab]||{},person=workers.map(u=>[u.id,u.name]);
 const select=(name,options,v,attrs='')=>`<select aria-label="${e(name)}" ${attrs} name="${e(name)}">${options.map(([k,t])=>`<option value="${e(k)}" ${String(k)===String(v)?'selected':''}>${e(t)}</option>`).join('')}</select>`;
 const filter=(txt,k,opts)=>field(txt,select(txt,[['', 'Все'],...opts],f[k]||'',`data-filter="${k}"`));
 const chip=(txt,kind='')=>`<span class="pill ${kind}">${e(txt)}</span>`;
 const btn=(t,a,classes='')=>`<button type="button" data-action="${e(a)}" class="${classes}">${e(t)}</button>`;
 const detailLink=(label,type,id)=>btn(label,type+'-'+id,'textlink');
 const table=(labels,rows,empty='По этим условиям записей нет.')=>`<div class="tablebox"><table><thead><tr>${labels.map(x=>`<th scope="col">${e(x)}</th>`).join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${labels.length}" class="nothing">${empty}</td></tr>`}</tbody></table></div>`;
 const header=(title,sub,control='')=>`<header class="deskhead"><div><h1>${title}</h1><p>${e(sub)}</p></div>${control}</header>`;
 const section=(title,c,extra='')=>`<section class="desksection"><div class="cardhead"><h2>${title}</h2>${extra}</div>${c}</section>`;
 const hidden=id=>`<input type="hidden" name="id" value="${id}">`;
 const units=o=>o.lines.reduce((n,l)=>n+l.qty,0);
 const number=n=>num(n);
 let report=null,html='';
 if(tab==='home'){
  const tiles=[['Открытые задания',pending.length,'pipeline','Назначить или перенести'],['Ждут приёмки',orders.filter(o=>!o.review).length,'waiting','Проверить количество'],['Расхождения на разборе',orders.filter(o=>status(o)==='На разборе').length,'disputes','Уточнить причину'],['Сотрудники на смене',current.length,'roster','Посмотреть нагрузку']];
  html=header('Главная панель',new Date().toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Moscow'}),btn('＋ Создать задание','compose','primary'));
  html+=`<div class="deskmetrics">${tiles.map(([l,n,a,h])=>`<button class="deskmetric" data-action="${a}" type="button"><span>${e(l)}</span><strong>${num(n)}</strong><small>${e(h)}</small></button>`).join('')}</div>`;
  const workload=workers.map(u=>{const open=pending.filter(x=>x.user===u.id);return `<tr><td><b>${e(u.name)}</b></td><td>${chip(current.some(x=>x.user===u.id)?'На смене':'Вне смены',current.some(x=>x.user===u.id)?'':'gray')}</td><td>${open.length}</td><td>${open.length?e(open[0].title):'Свободен'}</td><td>${btn('Задания','worker-'+u.id,'textlink')}</td></tr>`});
  html+=charts(s);html+='<div class="quick"><button data-tab="charts">Все диаграммы</button><button data-tab="award">🏆 Работник месяца</button><button data-tab="profiles">Профили кладовщиков</button></div>';html+=section('Загрузка команды',table(['Кладовщик','Смена','Заданий','Первое в очереди',''],workload));
  const openIssues=(s.issues||[]).filter(x=>!x.closed);
  html+=`<div class="splitdesk">${section('Требуют приёмки',orders.filter(o=>!o.review).slice(0,4).map(o=>`<div class="workrow"><div><b>${e(o.ref)}</b><small>${e(o.market)} · ${e(name(o.user))} · ${num(units(o))} шт.</small></div>${detailLink('Принять','order',o.id)}</div>`).join('')||'<p>Все поставки проверены.</p>')}${section('Вопросы со смены',openIssues.slice(0,4).map(x=>`<div class="workrow"><div><b>${e(x.title)}</b><small>${e(name(x.user))} · ${e(x.text)}</small></div></div>`).join('')||'<p>Открытых вопросов нет.</p>',btn('Все вопросы','deskissues','textlink'))}</div>`;
 }else if(tab==='tasks'){
  const rows=tasks.filter(t=>(!f.user||t.user===f.user)&&(!f.status||(t.done?'done':'open')===f.status)&&(!f.priority||(t.priority||'Обычный')===f.priority));
  html=header('Диспетчер заданий','Исполнители, сроки и приоритеты работ на складе',btn('＋ Создать задание','compose','primary'));
  if(selected==='new'){
   html+=section('Новое задание',form('task',field('Название',input('title','Например, собрать поставку WB'))+field('Детали','<input name="detail" maxlength="180" placeholder="Город, стеллаж или комментарий">')+`<div class="formgrid">${field('Исполнитель',select('user',person,f.user))}${field('Срок','<input name="due" type="time">')}${field('Приоритет',select('priority',[['Обычный','Обычный'],['Срочный','Срочный']],'Обычный'))}</div>`+field('Тип задания',select('kind',[['plain','Обычное задание'],['pick','Сборка поставки']],'plain','data-kind'))+`<fieldset data-plan hidden disabled><legend>Состав поставки</legend>${field('Маркетплейс',select('market',['WB','Ozon','Яндекс Маркет'].map(m=>[m,m]),'WB'))}${field('Номер поставки',input('ref'))}<div data-plan-lines></div>${btn('Добавить позицию','planline')}</fieldset><div class="row">${submit('Назначить')}${btn('Отмена','dismiss')}</div>`));
  }
  const t=s.tasks.find(x=>x.id===selected);
  if(t&&!t.done){html+=section(e(t.title),form('dispatch',hidden(t.id)+`<div class="formgrid">${field('Исполнитель',select('user',person,t.user))}${field('Срок',`<input type="time" name="due" value="${e(t.due)}">`)}${field('Приоритет',select('priority',[['Обычный','Обычный'],['Срочный','Срочный']],t.priority||'Обычный'))}</div><div class="row">${submit('Сохранить изменения')}${btn('Отмена','dismiss')}</div>`))}
  html+=section('Задания',`<div class="filters">${filter('Кладовщик','user',person)}${filter('Статус','status',[['open','Открытые'],['done','Выполненные']])}${filter('Приоритет','priority',[['Обычный','Обычный'],['Срочный','Срочный']])}</div>`+table(['Задание','Исполнитель','Срок','Приоритет','Статус',''],rows.map(t=>`<tr><td><b>${e(t.title)}</b><small>${e(t.detail)}</small></td><td>${e(name(t.user))}</td><td>${e(t.due)||'—'}</td><td>${t.priority==='Срочный'?chip('Срочный','amber'):'Обычный'}</td><td>${chip(t.done?'Выполнено':'Открыто',t.done?'gray':'')}</td><td>${t.done?'':detailLink('Изменить','editjob',t.id)}</td></tr>`)));
 }else if(tab==='orders'){
  const states=['Ждёт приёмки','На разборе','Разобрано','Без расхождений'];
  const rows=orders.filter(o=>(!f.user||o.user===f.user)&&(!f.status||status(o)===f.status)&&(!f.market||o.market===f.market));
  html=header('Поставки и приёмка','Сверка по позициям и разбор недостач и излишков',btn('Скачать CSV','export'));
  const o=s.orders.find(o=>o.id===selected);
  if(o){const r=o.review;
   let detail=`<p>${e(o.market)} · ${e(o.store)} · ${e(name(o.user))}</p>`;
   const lines=table(['Товар','Собрано','Принято','Разница'],o.lines.map((l,i)=>`<tr><td>${e(l.name)}</td><td>${l.qty}</td><td>${r?r.actual[i]:`<input required type="number" min="0" max="10000000" name="actual" aria-label="Факт по товару ${e(l.name)}" value="${l.qty}">`}</td><td>${r?num(r.actual[i]-l.qty):'—'}</td></tr>`));
   const causes=['Сборка','Приёмка маркетплейса','В пути'];
   if(!r)detail+=form('review',hidden(o.id)+lines+field('Причина при расхождении',select('cause',['Уточняется',...causes].map(x=>[x,x]),'Уточняется'))+field('Комментарий','<textarea name="comment" maxlength="500"></textarea>')+submit('Подтвердить приёмку'));
   else{detail+=lines+`<p>${e(r.cause||'Принята без расхождений')}${r.comment?' · '+e(r.comment):''}</p><small>Проверил(а) ${e(name(r.by))} · ${when(r.time)}</small>`;
    if(r.cause==='Уточняется')detail+=form('cause',hidden(o.id)+field('Подтверждённая причина',select('cause',[['','Выберите причину'],...causes.map(x=>[x,x])],''))+field('Основание','<textarea name="note" required maxlength="300" placeholder="Что показала проверка?"></textarea>')+submit('Завершить разбор'));
    if(r.decision)detail+=`<p>${e(r.decision.note)}</p><small>Разобрал(а) ${e(name(r.decision.by))} · ${when(r.decision.time)}</small>`;
   }html+=section('Поставка '+e(o.ref),detail,btn('Закрыть','dismiss','textlink'));
  }
  const cols=['Поставка','Маркетплейс','Сборщик','Собрано, шт.','Недостача','Излишек','Статус'];
  const data=rows.map(o=>{const d=delta(o);return [o.ref,o.market,name(o.user),units(o),o.review?d.missing:'',o.review?d.extra:'',status(o)]});
  report={file:'stock-postavki',cols,rows:data};
  html+=section('Реестр поставок',`<div class="filters">${filter('Статус','status',states.map(x=>[x,x]))}${filter('Маркетплейс','market',['WB','Ozon','Яндекс Маркет'].map(x=>[x,x]))}${filter('Сборщик','user',person)}</div>`+table(cols,data.map((r,i)=>`<tr><td>${detailLink(r[0],'order',rows[i].id)}</td>${r.slice(1,6).map(x=>`<td>${x===''?'—':e(x)}</td>`).join('')}<td>${chip(r[6],r[6]==='На разборе'?'amber':r[6]==='Без расхождений'?'gray':'')}</td></tr>`)),chip(rows.length+' записей','gray'));
 }else if(tab==='stats'){
  const month=f.month||lib.monthKey(new Date());const rows=lib.stats(s,users,month);
  const cols=['Сотрудник','Смены','Поставки','Поставок за смену','Проверено поставок','Проверено, шт.','Недостача сборки','Излишек сборки','Ошибок на 1000 шт.'];
  const data=rows.map(x=>[x.name,x.shifts,x.count,x.shifts?number(x.rate):'—',x.checked,x.units,x.missing,x.extra,x.units?number((x.missing+x.extra)*1000/x.units):'—']);
  report={file:'stock-komanda-'+month,cols,rows:data};
  html=header('Результаты команды','Поставки и точность сборки по завершённым сменам',btn('Скачать CSV','export'))+section('Сводка за месяц',`<div class="filters">${field('Месяц',`<input type="month" data-filter="month" value="${e(month)}" required>`)}</div>`+table(cols,data.map(r=>'<tr>'+r.map((v,i)=>`<td>${i===0?'<b>'+e(v)+'</b>':e(v)}</td>`).join('')+'</tr>'))+`<p class="method">Смена относится к месяцу её открытия по Москве. В ошибки входят подтверждённые расхождения с причиной «Сборка». Прочерк означает, что данных для расчёта ещё нет.</p>`);
 }else if(tab==='audit'){
  html=header('Журнал управления','Назначения, переносы заданий и решения по расхождениям')+section('Последние изменения',table(['Время','Кто','Действие','Запись','Подробности'],[...(s.audit||[])].reverse().map(a=>`<tr>${[when(a.time),name(a.by),a.type,a.object,a.detail].map(k=>`<td>${e(k)}</td>`).join('')}</tr>`)));
 }
 return {html,report};
}
function charts(s){
 const data=[['Задания команды',[[ 'В очереди',s.tasks.filter(t=>!t.done).length],['Выполнены',s.tasks.filter(t=>t.done).length]]],['Приёмка поставок',[['Ожидают',s.orders.filter(o=>!o.review).length],['Без расхождений',s.orders.filter(o=>o.review&&!o.review.cause).length],['С расхождениями',s.orders.filter(o=>o.review?.cause).length]]]];
 return '<div class="splitdesk">'+data.map(([t,rows])=>`<section class="chart"><h2>${t}</h2>${rows.map(([l,n])=>`<div class="barrow"><span>${l}</span><div class="track"><i style="width:${100*n/Math.max(1,...rows.map(r=>r[1]))}%"></i></div><b>${n}</b></div>`).join('')}</section>`).join('')+'</div>'
}
function goodsIcon(g){const n=g.name.toLowerCase();return n.includes('перчат')?'🧤':n.includes('гирлянд')?'💡':n.includes('круж')?'☕':n.includes('полотен')?'🧺':n.includes('шоппер')?'🛍️':n.includes('щёт')?'🧹':'📦'}
function staffPanel(s,users,me,lib,e,tab,f){
 const manager=me.role!=='worker',all=manager?users.filter(u=>u.role==='worker'):[me],month=f.month||lib.monthKey(new Date()),ids=all.map(u=>u.id);
 const chosen=all.find(u=>u.id===f.staff)||all[0];
 const rank=lib.stats(s,all,month).filter(a=>a.units&&a.shifts).map(a=>({...a,score:a.rate*Math.max(0,1-(a.missing+a.extra)/a.units)})).sort((a,b)=>b.score-a.score);
 const winners=rank.filter(a=>Math.abs(a.score-rank[0].score)<1e-9);
 const num=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:3});
 const heading=t=>`<header class="deskhead"><h1>${t}</h1></header>`;
 const monthInput=`<label>Месяц<input type="month" data-filter="month" value="${e(month)}"></label>`;
 if(tab==='charts')return heading('Диаграммы склада')+insights(s,me,lib,f,e)+'<button type="button" class="primary" data-tab="money">Доходы и расходы</button>'+charts(s)+`<section><h2>Открытые задания по кладовщикам</h2>${all.map(u=>{const n=s.tasks.filter(t=>!t.done&&t.user===u.id).length;return `<div class="barrow"><span>${e(u.name)}</span><div class="track"><i style="width:${100*n/Math.max(1,...ids.map(id=>s.tasks.filter(t=>!t.done&&t.user===id).length))}%"></i></div><b>${n}</b></div>`}).join('')}</section>`;
 if(tab==='award')return heading('Работник месяца')+`<section>${monthInput}<h2 style="margin-top:16px">${winners.length?'🏆 '+winners.map(a=>e(a.name)).join(' и '):'Пока нет результатов'}</h2><p>Балл равен числу поставок за завершённую смену, умноженному на долю единиц без подтверждённых ошибок сборки. Для участия нужна хотя бы одна проверенная поставка за период. При равенстве баллов место делится.</p><div class="tablebox"><table><thead><tr><th>Кладовщик</th><th>Смены</th><th>Поставки за смену</th><th>Проверено поставок</th><th>Ошибки / проверено единиц</th><th>Балл</th></tr></thead><tbody>${rank.map(a=>`<tr><td>${e(a.name)}</td><td>${a.shifts}</td><td>${num(a.rate)}</td><td>${a.checked} из ${a.count}</td><td>${a.missing+a.extra} / ${a.units}</td><td><b>${num(a.score)}</b></td></tr>`).join('')}</tbody></table></div></section>`;
 if(!chosen)return heading('Профили кладовщиков')+'<section>Кладовщиков пока нет.</section>';
 const o=s.orders.filter(x=>x.user===chosen.id),reviews=o.filter(x=>x.review),clean=reviews.filter(x=>x.review.actual.every((n,i)=>n===x.lines[i].qty)).length,done=s.tasks.filter(x=>x.user===chosen.id&&x.done).length;
 const xp=10*reviews.length+5*done,level=Math.floor(xp/100)+1;
 const badges=[['Первая сборка',o.length,1,'поставка'],['Точно по списку',clean,3,'приёмки без расхождений'],['Десятка заданий',done,10,'выполненных заданий']];
 return heading(manager?'Профили кладовщиков':'Мой профиль')+`<section>${manager?`<label>Кладовщик<select data-filter="staff">${all.map(u=>`<option value="${e(u.id)}" ${u.id===chosen.id?'selected':''}>${e(u.name)}</option>`).join('')}</select></label>`:''}<h2 style="margin-top:18px">${e(chosen.name)}</h2><p><b>Уровень ${level}</b> · ${xp} очков за всё время</p><progress max="100" value="${xp%100}"></progress><small>До следующего уровня ${100-xp%100} очков. Проверенная поставка даёт 10 очков, выполненное задание — 5.</small></section><section><h2>Достижения</h2>${badges.map(([t,v,target,unit])=>`<div class="workrow"><div><b>${v>=target?'🏅 ':''}${t}</b><small>${target} · ${unit}</small></div><span class="pill">${v>=target?'Получено':v+' / '+target}</span></div>`).join('')}</section>`;
}
function inbox(s,me,users,f,e){
 const worker=me.role==='worker',messages=s.messages||[],groups=new Map(),name=id=>users.find(u=>u.id===id)?.name||id;
 for(const m of messages){const id=m.thread||('old-'+[m.from,m.to].sort().join('-'));if(!groups.has(id))groups.set(id,[]);groups.get(id).push(m)}
 const threads=[...groups].sort((a,b)=>b[1].at(-1).id-a[1].at(-1).id);
 const picked=threads.find(([id])=>String(id)===String(f.ticket)),newTicket=f.ticket==='new';
 const btn=(a,t,c='')=>`<button type="button" data-action="${e(a)}" class="${c}">${t}</button>`;
 const people=users.filter(u=>u.role!=='worker');
 let main='';
 if(newTicket&&worker){main=`<section><h2>Новое обращение</h2><form data-op="ticket"><label>Кому<select name="to" required>${people.map(u=>`<option value="${e(u.id)}">${e(name(u.id))} · ${e(u.role==='boss'?'руководитель':'заместитель')}</option>`).join('')}</select></label><label>Тема<input name="subject" required maxlength="100" placeholder="Например, не хватает товара"></label><label>Сообщение<textarea name="text" required maxlength="1500"></textarea></label>${btn('deliver','Отправить обращение','primary')}</form></section>`}
 else if(picked){const [id,ms]=picked,first=ms[0],peer=first.from===me.id?first.to:first.from;main=`<section><div class="cardhead"><div><small>Переписка · ${e(name(peer))}</small><h2>${e(first.subject||'Переписка по складу')}</h2></div>${btn('ticketlist','К списку')}</div><div class='row'>${btn('toggle-ticket',first.closed?'Открыть снова':'Отметить решённым')} ${first.closed?'Решено':''}</div><div class="thread">${ms.map(m=>`<div class="bubble ${m.from===me.id?'mine':''}"><b>${e(name(m.from))}</b><div>${e(m.text)}</div><small>${new Date(m.time).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small></div>`).join('')}</div><form data-op="reply" ${first.closed?'style="display:none"':''}><input type="hidden" name="thread" value="${e(id)}"><label>Ответ<textarea name="text" required maxlength="1500" placeholder="Написать ответ…"></textarea></label>${btn('deliver','Отправить','primary')}</form></section>`}
 const list=threads.map(([id,ms])=>{const first=ms[0],last=ms.at(-1),peer=first.from===me.id?first.to:first.from;return `<button type="button" class="ticketrow" data-action="thread-${e(id)}"><span><b>${e(first.subject||'Переписка по складу')}</b><small>${e(name(peer))} · ${e(last.text.slice(0,75))}</small></span><span class="pill ${last.from===me.id?'gray':''}">${first.closed?'Решено':last.from===me.id?'Отправлено':'Ждёт ответа'}</span></button>`}).join('');
 return `<header class="deskhead"><h1>${worker?'Мои обращения':'Входящие обращения'}</h1>${worker?btn('newticket','＋ Новое обращение','primary'):''}</header>${main||`<section>${list||`<p>${worker?'Обращений пока нет. Создай первое и выбери руководителя.':'Пока никто не написал. Здесь появятся обращения, адресованные тебе.'}</p>`}</section>`}`;
}
function extraPanel(tab,s,me,users,f,e,lib){
 const peerOptions=users.filter(u=>me.role==='worker'?u.role!=='worker':u.role==='worker');
 if(tab==='chat')return inbox(s,me,users,f,e);
 const month=f.month||lib.monthKey(new Date()),rows=(s.finance||[]).filter(x=>x.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
 const sum=k=>rows.filter(x=>x.kind===k).reduce((a,x)=>a+x.cents,0),inc=sum('Доход'),exp=sum('Расход'),rub=x=>(x/100).toLocaleString('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:2});
 return `<header class="deskhead"><h1>Доходы и расходы</h1></header><section><label>Месяц<input type="month" data-filter="month" value="${e(month)}"></label><h2 style="margin-top:16px">Движение денег за месяц</h2>${[['Доход',inc],['Расход',exp]].map(([k,n],i)=>`<div class="moneybar"><span>${k}</span><strong>${rub(n)}</strong><div class="track"><i style="background:${i?'#da8041':'#2667ca'};width:${100*n/Math.max(1,inc,exp)}%"></i></div></div>`).join('')}<p><b>Разница за месяц · ${rub(inc-exp)}</b></p></section><section><h2>Операции</h2><details><summary>Добавить доход или расход</summary><form data-op="money"><label>Тип<select name="kind"><option>Доход</option><option>Расход</option></select></label><label>Дата<input required type="date" name="date" value="${month===lib.monthKey(new Date())?new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'}):month+'-01'}"></label><label>Сумма, ₽<input name="amount" type="number" min=".01" max="100000000" step=".01" required></label><label>Категория<select name="category"><option>Прочее</option><option>Закупки</option><option>Логистика</option><option>Оплата труда</option><option>Комиссии</option></select></label><label>Основание<input name="memo" maxlength="160" required></label><button class="primary">Записать</button></form></details>${rows.map(x=>`<div class="workrow"><div><b>${e(x.memo)}</b><small>${e(x.date)} · ${e(x.kind)}</small></div><strong>${rub(x.cents)}</strong></div>`).join('')||'<p>За выбранный месяц операций нет.</p>'}</section>`
}
function insights(s,me,lib,f,e,pay=false){
 const month=f.month||lib.monthKey(new Date()),rub=n=>n.toLocaleString('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:2}),monthField=`<label>Период<input type="month" data-filter="month" value="${e(month)}"></label>`;
 const card=(title,val)=>`<div class="finmetric"><small>${title}</small><strong>${val}</strong></div>`;
 if(pay){
  const shifts=s.shifts.filter(t=>t.user===me.id&&t.end&&lib.monthKey(t.start)===month),orders=s.orders.filter(o=>o.user===me.id),model=f.model||'mix',base=model==='shift'?3000:model==='mix'?2300:0,bonus=model==='pick'?450:model==='mix'?150:0;
  const detail=shifts.map(h=>({date:new Date(h.start).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'}),count:orders.filter(o=>o.shift===h.id).length})),count=detail.reduce((a,b)=>a+b.count,0);
  return `<header class="deskhead"><div><h1>Мой заработок</h1><p>Учебный расчёт · ${e(me.name)}</p></div></header><section><div class="filters">${monthField}<label>Схема оплаты<select data-filter="model">${[['mix','Смена + поставки'],['shift','За смену'],['pick','За поставку']].map(([k,t])=>`<option value="${k}" ${k===model?'selected':''}>${t}</option>`).join('')}</select></label></div><p>Пример ставок: ${rub(base)} за закрытую смену и ${rub(bonus)} за собранную поставку в этой смене.</p><div class="finmetrics">${card('За смены',rub(shifts.length*base))}${card('За поставки',rub(count*bonus))}${card('Итого за месяц',rub(shifts.length*base+count*bonus))}${card('Среднее за смену',shifts.length?rub(base+count*bonus/shifts.length):'—')}</div></section><section><h2>Заработок по сменам</h2>${detail.map(d=>{const amount=base+d.count*bonus,peak=Math.max(1,...detail.map(v=>base+v.count*bonus));return `<div class="moneybar"><span>${d.date}</span><strong>${rub(amount)}</strong><div class="track"><i style="width:${100*amount/peak}%;background:#2865d5"></i></div></div>`}).join('')||'<p>Нет завершённых смен.</p>'}</section><section><h2>Расчёт по сменам</h2>${detail.map(d=>`<div class="workrow"><div><b>${d.date}</b><small>${rub(base)} + ${d.count} × ${rub(bonus)}</small></div><strong>${rub(base+d.count*bonus)}</strong></div>`).join('')||'<p>За этот месяц пока нет закрытых смен.</p>'}</section>`;
 }
 const rows=(s.finance||[]).filter(x=>x.date.startsWith(month+'-')),days=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate(),series=[Array(days).fill(0),Array(days).fill(0)],cats=new Map();
 for(const x of rows){const day=+x.date.slice(8)-1,k=x.kind==='Доход'?0:1;series[k][day]+=x.cents/100;if(k){const c=x.category||(/логист/i.test(x.memo)?'Логистика':/закуп/i.test(x.memo)?'Закупки':'Прочее');cats.set(c,(cats.get(c)||0)+x.cents/100)}}
 const sums=series.map(a=>a.reduce((x,y)=>x+y,0)),max=Math.max(1,...series.flat()),colors=['#2865d5','#dc812d','#21a694','#9c68bd','#8290a8'],point=(i,v)=>`${45+i*490/(days-1)},${125-100*v/max}`;
 const chart=`<svg viewBox="0 0 560 150" role="img" aria-label="Поступления и расходы по дням в рублях">${[0,.5,1].map(n=>`<path d="M45 ${125-100*n}H535" stroke="#dce5f1"/><text x="42" y="${129-100*n}" text-anchor="end" font-size="11">${(max*n/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})}</text>`).join('')}${series.map((a,k)=>`<polyline fill="none" stroke="${colors[k]}" stroke-width="2.5" points="${a.map((v,i)=>point(i,v)).join(' ')}"/>${a.map((v,i)=>v?`<circle cx="${point(i,v).split(',')[0]}" cy="${point(i,v).split(',')[1]}" r="4" fill="${colors[k]}"><title>${i+1} · ${k?'Расход':'Доход'} ${rub(v)}</title></circle>`:'').join('')}`).join('')}${[1,8,15,22,days].map(day=>`<text x="${45+(day-1)*490/(days-1)}" y="145" text-anchor="middle" font-size="12">${day}</text>`).join('')}</svg>`;
 let acc=0;const entries=[...cats].sort((a,b)=>b[1]-a[1]),gradient=entries.map(([c,v],i)=>{const from=acc;acc+=v/sums[1]*100;return `${colors[i%colors.length]} ${from}% ${acc}%`}).join(',');
 const prior=new Date(month+'-15T12:00:00Z');prior.setUTCMonth(prior.getUTCMonth()-1);const prev=prior.toISOString().slice(0,7),previous=(s.finance||[]).filter(x=>x.date.startsWith(prev)),priorSum=k=>previous.filter(x=>x.kind===k).reduce((a,x)=>a+x.cents/100,0);
 const comparison=previous.length?[['Поступления',sums[0],priorSum('Доход')],['Расходы',sums[1],priorSum('Расход')],['Разница',sums[0]-sums[1],priorSum('Доход')-priorSum('Расход')]].map(([label,current,last])=>`<div class="workrow"><span>${label}</span><span>${rub(last)} → ${rub(current)}</span><b>${current>last?'+':''}${rub(current-last)}</b></div>`).join(''):'<p>За предыдущий месяц операций пока нет.</p>';
 return `<section><div class="cardhead"><h2>Финансовая сводка</h2>${monthField}</div><div class="finmetrics">${card('Поступления',rub(sums[0]))}${card('Расходы',rub(sums[1]))}${card('Разница',rub(sums[0]-sums[1]))}</div><div class="fingrid"><div><h3>Движение денег по дням</h3><small>Тысячи ₽ · день месяца</small>${chart}<small>🔵 Поступления　🟠 Расходы</small></div><div><h3>Структура расходов</h3><div class="ringlayout"><div class="finring" style="background:${gradient?'conic-gradient('+gradient+')':'#e3ebf6'}"></div><div>${entries.map(([c,v],i)=>`<div><i style="color:${colors[i%colors.length]}">●</i> ${e(c)} · ${rub(v)} (${Math.round(v/sums[1]*100)}%)</div>`).join('')||'Нет расходов'}</div></div></div></div><details><summary>Сравнить с предыдущим месяцем · ${prev}</summary>${comparison}</details></section>`;
}

function catalog(s,manager,e,num){
 return `<section><div class="cardhead"><h2>Каталог</h2><span data-found aria-live="polite"></span></div><div class="filters"><label>Найти товар<input type="search" data-gsearch placeholder="Название, артикул, штрихкод или ID"></label><label>Остаток<select data-gstock><option value="">Все товары</option><option value="low">До 20 шт. включительно</option><option value="zero">Нет на складе</option></select></label></div>${s.goods.map(g=>`<div class="item" data-grow="${e([g.name,g.sku,g.barcode,g.id].filter(x=>x!=null).join(' ').toLocaleLowerCase('ru'))}" data-qty="${g.qty}"><div class="gproduct"><span class="gpic" aria-hidden="true">${goodsIcon(g)}</span><div><b>${e(g.name)}</b><small>${e(g.sku||'')} · ID ${g.id} · ${e(g.store)} · ${e(g.company)}${g.barcode?' · '+e(g.barcode):''}</small></div></div><strong>${num(g.qty)} шт.</strong>${manager?`<button type="button" data-action="supply-${g.id}">Пополнить</button>`:''}</div>`).join('')}<p data-gnone hidden>Товаров по этим условиям нет.</p></section>`}
function setupGoods(root,filters){
 const search=root.querySelector('[data-gsearch]');if(!search)return;
 const select=root.querySelector('[data-gstock]'),f=filters.goods||{};search.value=f.query||'';select.value=f.stock||'';
 function apply(){const query=search.value.trim().toLocaleLowerCase('ru'),stock=select.value;filters.goods={query:search.value,stock};let count=0;
 for(const row of root.querySelectorAll('[data-grow]')){const qty=Number(row.dataset.qty),show=row.dataset.grow.includes(query)&&(!stock||(stock==='low'?qty<=20:qty===0));row.style.display=show?'':'none';if(show)count++}root.querySelector('[data-found]').textContent='Найдено: '+count;root.querySelector('[data-gnone]').hidden=count>0}
 search.oninput=apply;select.onchange=apply;apply()}

function interfaceStock(root,api,lib){
 const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const when=s=>new Date(s).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
 const opt=(v,label)=>`<option value="${e(v)}">${e(label)}</option>`;
 const field=(label,html)=>`<label>${label}${html}</label>`;
 const input=(name,placeholder='',type='text',min=0)=>`<input name="${name}" ${type==='number'?`min="${min}" max="10000000" step="1"`:'maxlength="120"'} type="${type}" placeholder="${e(placeholder)}" required>`;
 const button=(label,action)=>`<button type="button" data-action="${action}">${label}</button>`;
 const submit=t=>`<button type="button" data-action="deliver" class="primary">${t}</button>`;
 const form=(op,inner)=>`<form data-op="${op}">${inner}</form>`;
 const empty=t=>`<p class="muted">${t}</p>`;
 const total=o=>o.lines.reduce((a,l)=>a+l.qty,0);
 let report=null,selected=null,filters={};
 let pack,tab='home',focusOrder=null,msg='',busy=false;
 const paletteMemory=new Map();
 function palette(){const key='stock.account.theme.'+(pack?.me?.id||'guest');let theme=paletteMemory.get(key);try{theme=localStorage.getItem(key)||theme}catch{}return {key,theme:theme==='dark'?'dark':'light'}}
 function paintTheme(){const {theme}=palette();root.dataset.theme=theme;const control=root.querySelector('.switcher');if(control){control.setAttribute('aria-checked',String(theme==='dark'));control.querySelector('.themelabel').textContent=theme==='dark'?'Тёмная':'Светлая'}document.body.style.backgroundColor=theme==='dark'?'#101925':'#eaf0fa'}


 function userName(id){return pack.users.find(u=>u.id===id)?.name||id}
 function draw(){report=null;let body='',nav='',controls='';
  if(!pack||!pack.me){
   body=`<section class="loginbox"><h1>Вход в STOCK</h1>${form('login',field('Логин',input('login'))+field('Пароль','<input type="password" name="password" autocomplete="current-password" required>')+submit('Войти'))}${api.demo?'<details open><summary>Доступ для демо</summary><p>Руководитель <b>pavel</b> · заместитель <b>lena</b> · кладовщик <b>mira</b></p><p>Пароль для примера <b>stock2026</b></p><div class="row"><button type="button" class="primary" data-action="quick-boss">Войти как руководитель</button><button type="button" data-action="quick-worker">Войти как кладовщик</button><button type="button" data-action="quick-deputy">Войти как заместитель</button></div></details>':''}</section>`;
  }else{
   const {me,state:s,users}=pack,manager=me.role!=='worker',active=s.shifts.find(x=>x.user===me.id&&!x.end);
   controls=api.switch?field('Демо-кабинет',`<select aria-label="Демо-кабинет" data-switch>${users.map(u=>opt(u.id,lib.roles[u.role]+' · '+u.name)).join('')}</select>`):button('Выйти','logout');
   const tabs=manager?{home:['Пульт','warehouse'],money:['Финансы','chart-column'],chat:['Чат','message-circle'],charts:['Диаграммы','chart-column'],profiles:['Профили','users'],award:['Работник месяца','award'],overview:['Обзор склада','layers'],tasks:['Задания','clipboard-list'],orders:['Приёмка','truck'],goods:['Товары','package'],issues:['Вопросы','circle-help'],stats:['Отчёты','chart-column'],audit:['Журнал','history'],incoming:['В пути','truck']}:{home:['Моя смена','warehouse'],pay:['Мой заработок','wallet'],tasks:['Задания','clipboard-list'],chat:['Чат','message-circle'],profiles:['Мой профиль','user'],orders:['Поставки','truck'],goods:['Товары','package'],history:['История','history'],stats:['Мои итоги','chart-column']};
   nav=`<nav id="stock-nav" aria-label="Разделы склада"><button class="menuclose" type="button" data-action="closemenu">× Закрыть меню</button>${Object.entries(tabs).map(([k,[v,n]])=>`<button type="button" data-tab="${k}" aria-pressed="${k===tab}"><span class="ico" aria-hidden="true"><i data-lucide="${n}"></i><em>${({home:"⌂",tasks:"☷",orders:"⇥",goods:"◇",money:"₽",chat:"✉",pay:"₽",charts:"▥",award:"☆",profiles:"◎",overview:"▤",history:"◴",stats:"▥",issues:"?",audit:"◴",incoming:"⇢"})[k]}</em></span><span>${v}</span></button>`).join('')}</nav>`;
   const title=(h,sub)=>`<header class="plain"><h1>${h}</h1><p>${e(sub)}</p></header>`;
   if(tab==='pay'&&!manager){body=insights(s,me,lib,filters.pay||{},e,true)}else if(tab==='chat'||manager&&tab==='money'){body=extraPanel(tab,s,me,users,filters[tab]||{},e,lib)}else if(tab==='profiles'||manager&&['charts','award'].includes(tab)){body=staffPanel(s,users,me,lib,e,tab,filters[tab]||{})}else if(manager&&['home','tasks','orders','stats','audit'].includes(tab)){
    const desk=managerDesk({tab,s,users,me,lib,filters,selected,e,num,when,field,input,submit,form});body=desk.html;report=desk.report;if(tab==='home'){const pos=body.indexOf('<section');body=body.slice(0,pos)+insights(s,me,lib,filters.home||{},e)+body.slice(pos)}
   }else if(['home','overview','tasks','issues','incoming','history'].includes(tab)){
    body=warehouseUI({s,me,users,manager,active,tab:tab==='overview'?'home':tab,e,num,when,field,input,form,opt,submit,button,empty,lib});
   }else if(tab==='goods'){
    body=title('Товары','Остатки отдельно по магазину и ИП');
    body+=catalog(s,manager,e,num);
    if(manager)body+=`<section><h2>Новый товар</h2>${form('product',field('Название',input('name'))+field('Магазин',input('store'))+field('ИП',input('company'))+field('Штрихкод (по желанию)','<input name="barcode" maxlength="80">')+field('Начальный остаток, шт.',input('qty','0','number'))+submit('Добавить товар'))}</section>`+(s.goods.length?`<section><h2>Приход на склад</h2>${form('restock',field('Товар',`<select name="product">${s.goods.map(g=>opt(g.id,g.name+' · '+g.store+' · ID '+g.id)).join('')}</select>`)+field('Количество, шт.',input('qty','','number',1))+submit('Записать приход'))}</section>`:'');
   }else if(tab==='orders'){
    body=title('Поставки',manager?'Сборщики, состав и результаты приёмки':'Собранные тобой поставки');
    if(active&&!manager&&s.goods.some(g=>g.qty>0)){
     body+=`<section><details ${focusOrder==='new'?'open':''}><summary>Записать поставку</summary>${form('ship',field('Маркетплейс','<select name="market"><option>WB</option><option>Ozon</option><option>Яндекс Маркет</option></select>')+field('Номер поставки',input('ref','Например, 48501'))+`<div data-lines></div>`+button('Добавить позицию','line')+submit('Сохранить поставку'))}</details></section>`;
    }else if(!manager)body+=empty(active?'Для сборки нужен товар с остатком.':'Чтобы записать новую поставку, открой смену.');
    for(const o of [...s.orders].reverse()){
     const review=o.review,delta=review?review.actual.reduce((a,v,i)=>a+Math.abs(v-o.lines[i].qty),0):0;
     body+=`<section><div class="item"><div><small>${e(o.market)} · ${e(o.store)} · ${e(o.company)}</small><h2>Поставка ${e(o.ref)}</h2></div><span class="tag">${review?(delta?'Есть расхождение':'Принята'):'Ждёт приёмки'}</span></div><p>${e(userName(o.user))} · ${when(o.created)} · ${num(total(o))} шт.</p><details ${o.id===focusOrder?'open':''}><summary>${manager&&!review?'Внести результат приёмки':'Состав и приёмка'}</summary>`;
     const lineRows=o.lines.map((l,i)=>`<div class="item"><div><b>${e(l.name)}</b><small>ID ${l.product} · собрано ${l.qty} шт.</small></div>${review?`<span>Принято ${review.actual[i]} шт.</span>`:manager?field('Факт, шт.',`<input name="actual" aria-label="Факт по товару ${e(l.name)}" value="${l.qty}" min="0" max="10000000" type="number" required>`):''}</div>`).join('');
     body+=review||!manager?lineRows:form('review',`<input type="hidden" name="id" value="${o.id}">${lineRows}`+field('Причина расхождения','<select name="cause"><option>Уточняется</option><option>Сборка</option><option>Приёмка маркетплейса</option><option>В пути</option></select>')+field('Комментарий','<textarea name="comment" maxlength="500"></textarea>')+submit('Подтвердить приёмку'));
     if(review)body+=`<p>${review.cause?e(review.cause)+' · ':''}${e(review.comment)}</p><small>Проверил(а) ${e(userName(review.by))} · ${when(review.time)}</small>`;
     body+='</details></section>';
    }
    if(!s.orders.length)body+=empty('Поставок пока нет.');
   }else{
    const month=lib.monthKey(new Date());body=title(tabs.stats[0],'Итоги за '+month+' по завершённым сменам');
    for(const a of lib.stats(s,manager?users:[me],month)){
     body+=`<section><div class="item"><h2>${e(a.name)}</h2><strong>${a.shifts?num(a.rate):'—'} пост./смену</strong></div><p>${a.shifts} смен · ${a.count} поставок · проверено ${a.checked} из ${a.count}</p><small>Проверено ${num(a.units)} шт. · Недостача при сборке ${num(a.missing)} шт. · Излишек ${num(a.extra)} шт. · Расхождений на 1000 проверенных единиц: ${a.units?num((a.missing+a.extra)*1000/a.units):"—"}.</small></section>`;
    }body+=empty('Поставки относятся к месяцу начала смены по Москве. Ошибки сборки учитываются после подтверждения причины.');
   }
  }
  root.innerHTML=`<div class="stock-frame ${pack?.me&&pack.me.role!=='worker'?'manager-frame':''}"><div class="top">${pack?.me?'<button type="button" class="menuopen" aria-label="Открыть меню" aria-expanded="false" aria-controls="stock-nav" data-action="openmenu">☰</button>':''}<div class="wordmark"><span class="logo" aria-hidden="true"><b></b><b></b><b></b></span><div><strong>STOCK</strong><small>${pack?.me?.role==='worker'?'Рабочее место кладовщика':'Управление складом'}</small></div></div>${pack?.me?'<button type="button" data-tab="chat">✉ Чат</button>':''}<button class="switcher" type="button" role="switch" aria-label="Тёмная тема" data-action="theme"><span class="rail"><i></i></span><span class="themelabel"></span></button>${controls}</div>${pack?.me?'<button type="button" aria-label="Закрыть меню" class="scrim" data-action="closemenu"></button>':''}${nav}<main><div role="status" aria-live="polite">${e(msg)}</div>${body}</main></div>`;
  paintTheme();setupGoods(root,filters);
  const threadBox=root.querySelector('.thread');if(threadBox)threadBox.scrollTop=threadBox.scrollHeight;
  if(globalThis.lucide?.createIcons){globalThis.lucide.createIcons({root,attrs:{width:18,height:18,"stroke-width":1.7}})}
  if(api.switch&&pack?.me)root.querySelector('[data-switch]').value=pack.me.id;
  if(root.querySelector('[data-lines]'))addLine();
  if(root.querySelector('[data-plan-lines]'))addLine(true);
 }
 function addLine(plan=false){
  const gs=pack.state.goods.filter(g=>g.qty);
  root.querySelector(plan?'[data-plan-lines]':'[data-lines]').insertAdjacentHTML('beforeend',`<div class="pick">${field('Товар',`<select name="product">${gs.map(g=>opt(g.id,g.name+' · '+g.store+' · '+g.company+' · ID '+g.id+' · '+g.qty+' шт.')).join('')}</select>`)}${field('Собрано, шт.',input('qty','','number',1))}${button('Убрать','remove')}</div>`);
 }
 async function refresh(){pack=await api.read();draw()}
 async function run(fn,success){if(busy)return;busy=true;try{await fn();msg=success;await refresh()}catch(err){msg=err.message;const status=root.querySelector('[role=status]');if(status)status.textContent=msg;if(err.stale)await refresh()}finally{busy=false}}
 function send(op,data={}){return api.act({op,data,revision:pack.state.revision})}
 root.addEventListener('change',ev=>{
  if(ev.target.matches('[data-filter]')){filters[tab]={...filters[tab],[ev.target.dataset.filter]:ev.target.value};selected=null;msg='';draw();return}
  if(ev.target.matches('[data-kind]')){const box=ev.target.form.querySelector('[data-plan]');box.disabled=box.hidden=ev.target.value!=='pick';return}
  if(ev.target.matches('[data-switch]')){api.switch(ev.target.value);filters={};selected=null;tab='home';focusOrder=null;msg='';refresh()}});
 root.addEventListener('click',ev=>{
  const b=ev.target.closest('button');if(!b||busy)return;
  if(b.dataset.tab){root.querySelector('.top')?.scrollIntoView({block:'nearest'});tab=b.dataset.tab;selected=null;focusOrder=null;msg='';draw();return}
  const a=b.dataset.action;if(!a)return;
  if(api.demo&&['quick-boss','quick-worker','quick-deputy'].includes(a)){run(()=>api.login({login:{'quick-boss':'pavel','quick-worker':'mira','quick-deputy':'lena'}[a],password:'stock2026'}),'');return}
  if(a==='theme'){const {key,theme}=palette(),next=theme==='light'?'dark':'light';paletteMemory.set(key,next);try{localStorage.setItem(key,next)}catch{}paintTheme();return}
  if(a==='openmenu'||a==='closemenu'){const open=a==='openmenu';root.querySelector('.stock-frame').classList.toggle('drawer',open);const toggle=root.querySelector('.menuopen');toggle.setAttribute('aria-expanded',String(open));(open?root.querySelector('.menuclose'):toggle).focus();return}
  if(a.startsWith('supply-')){const f=root.querySelector('form[data-op=restock]');if(f){f.elements.product.value=a.slice(7);f.elements.qty.focus();f.scrollIntoView({block:'center'})}return}
  if(a==='toggle-ticket'){const thread=String(filters.chat?.ticket);const first=pack.state.messages.find(m=>(m.thread||('old-'+[m.from,m.to].sort().join('-')))===thread);if(first)run(()=>send('ticketstate',{thread,closed:!first.closed}),first.closed?'Обращение открыто.':'Обращение решено.');return}
  if(a==='newticket'||a==='ticketlist'||a.startsWith('thread-')){filters.chat={ticket:a==='newticket'?'new':a==='ticketlist'?'':a.slice(7)};msg='';draw();return}
  if(a==='deliver'){const f=b.closest('form');if(f.reportValidity())f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return}
  if(a==='reloadchat'){const draft=root.querySelector('[name=text]')?.value||'';refresh().then(()=>{const t=root.querySelector('[name=text]');if(t)t.value=draft});return}
  if(a==='export'&&report){const cell=v=>{let s=String(v??'');if(/^[=+@\-\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};const rows=[report.cols,...report.rows].map(r=>r.map(cell).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',rows],{type:'text/csv;charset=utf-8'}));const l=document.createElement('a');l.href=url;l.download=report.file+'.csv';root.append(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);return}
  if(a==='roster'){const target=root.querySelector('.desksection');target?.scrollIntoView({block:'nearest'});const first=target?.querySelector('button');first?.focus({preventScroll:true});return}
  if(a==='planline'){addLine(true);return}
  if(['compose','dismiss','pipeline','waiting','disputes','team','deskissues'].includes(a)||a.startsWith('order-')||a.startsWith('editjob-')||a.startsWith('worker-')){
   selected=null;msg='';
   if(a==='compose'){tab='tasks';selected='new'}
   if(a==='pipeline'){tab='tasks';filters.tasks={status:'open'}}
   if(a==='waiting'||a==='disputes'){tab='orders';filters.orders={status:a==='waiting'?'Ждёт приёмки':'На разборе'}}
   if(a==='team')tab='stats';if(a==='deskissues')tab='issues';
   if(a.startsWith('worker-')){tab='tasks';filters.tasks={user:a.slice(7),status:'open'}}
   if(a.startsWith('order-')){tab='orders';selected=Number(a.slice(6))}
   if(a.startsWith('editjob-')){tab='tasks';selected=Number(a.slice(8))}
   draw();return
  }
  if(a==='newShip'){tab='orders';focusOrder='new';msg='';draw()}
  else if(a==='line')addLine();
  else if(a==='remove')b.closest('.pick').remove();
  else if(a==='logout')run(async()=>{await api.logout();filters={};selected=null;focusOrder=null;tab='home'},'');
  else if(a==='start'||a==='stop')run(()=>send(a),a==='start'?'Смена открыта.':'Смена закрыта.');
  else if(a.startsWith('pick-')){const t=pack.state.tasks.find(x=>x.id===Number(a.slice(5))),g=pack.state.goods.find(x=>x.id===t.pick.lines[0].product);run(()=>send('ship',{...t.pick,store:g.store,company:g.company,taskId:t.id}),'Поставка '+t.pick.ref+' записана. Задание выполнено.')}
  else if(a.startsWith('resolve-'))run(()=>send('resolve',{id:Number(a.slice(8))}),'Вопрос закрыт.');
  else if(a.startsWith('finish-'))run(()=>send('finish',{id:Number(a.slice(7))}),'Задание выполнено.');
 });
 root.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&root.querySelector('.drawer'))root.querySelector('.menuclose').click()});
 root.addEventListener('submit',ev=>{
  ev.preventDefault();const f=ev.target,op=f.dataset.op,fd=new FormData(f),d=Object.fromEntries(fd);
  if(op==='ticket'||op==='reply'){const startId=pack.state.nextId;run(async()=>{try{await send(op,d)}catch(err){if(!err.stale&&!String(err.message).includes('обновил'))throw err;pack=await api.read();await send(op,d)}if(op==='ticket'){const latest=await api.read();const sent=latest.state.messages.filter(m=>m.from===latest.me.id&&m.subject===d.subject.trim()&&m.to===d.to&&m.id>=startId).at(-1);filters.chat={ticket:sent?.thread||''}}},'Сообщение отправлено.');return}
  if(op==='login'){run(()=>api.login(d),'');return}
  if(op==='ship'){d.lines=Array.from(f.querySelectorAll('.pick'),el=>({product:Number(el.querySelector('select').value),qty:Number(el.querySelector('input').value)}));const g=pack.state.goods.find(x=>x.id===d.lines[0]?.product);d.store=g?.store;d.company=g?.company}
  if(['problem','dispatch','cause'].includes(op))d.id=Number(d.id);
  if(op==='task'&&d.kind==='pick'){d.pick={market:d.market,ref:d.ref,lines:Array.from(f.querySelectorAll('.pick'),el=>({product:Number(el.querySelector('select').value),qty:Number(el.querySelector('input').value)}))}}
  if(op==='review'){d.id=Number(d.id);d.actual=fd.getAll('actual').map(Number)}
  if(op==='product'||op==='restock')d.qty=Number(d.qty);
  if(op==='restock')d.product=Number(d.product);
  run(async()=>{await send(op,d);if(op==='money')filters.money={month:d.date.slice(0,7)};focusOrder=null;selected=null},op==='problem'?'Проблема отправлена. Руководитель увидит её в разделе «Вопросы».':op==='task'?'Задание назначено.':'Запись сохранена.');
 });
 const timer=setInterval(async()=>{if(!root.isConnected){clearInterval(timer);return}if(tab!=='chat'||!pack?.me||busy||document.hidden||filters.chat?.ticket==='new'||root.querySelector('.drawer'))return;const peer=filters.chat?.ticket,uid=pack.me.id,revision=pack.state.revision;try{const latest=await api.read();if(tab!=='chat'||busy||pack.me?.id!==uid||filters.chat?.ticket!==peer||pack.state.revision!==revision||latest.state?.revision===revision)return;const box=root.querySelector('[name=text]'),draft=box?.value||'',focused=box===document.activeElement;pack=latest;draw();const next=root.querySelector('[name=text]');if(next){next.value=draft;if(focused)next.focus()}}catch{}},5000);
 refresh().catch(err=>{root.textContent=err.message});
}
function newDemo(lib){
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
 let state,me=users[0];try{const prev=JSON.parse(localStorage.getItem(key));if(prev?.version===2&&prev.state?.nextId&&prev.state.goods?.length){state=prev.state;me=users.find(u=>u.id===prev.user)||me}}catch{}
 if(!state)state=initial();if(!state.finance){const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});state.finance=[{id:-1,date,kind:'Доход',cents:18600000,memo:'Пример · выплаты маркетплейсов'},{id:-2,date,kind:'Расход',cents:9200000,memo:'Пример · закупка товара'},{id:-3,date,kind:'Расход',cents:1850000,memo:'Пример · логистика'}]}me=null;
 function sync(){try{const last=JSON.parse(localStorage.getItem(key));if(last?.state?.revision>state.revision)state=last.state}catch{}}
 function save(){try{localStorage.setItem(key,JSON.stringify({version:2,state,user:me?.id}))}catch{}}
 return {demo:true,login(d){const u=users.find(x=>x.id===String(d.login).trim().toLowerCase());if(!u||d.password!=='stock2026')throw Error('Проверь логин и пароль');me=u},logout(){me=null},read(){sync();return me?{me,users,state:lib.view(state,me,users)}:{me:null}},act(request){sync();if(!me)throw Error('Войдите в кабинет');const next=JSON.parse(JSON.stringify(state));lib.act(next,me,users,request);state=next;save()}};
}
{ const lib=domain();interfaceStock(document.getElementById('stock-app'), newDemo(lib), lib); }
