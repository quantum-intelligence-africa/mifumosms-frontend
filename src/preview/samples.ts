// Sample answers for the heatmap's preview (see public/preview/guard.js). Invented names and numbers only:
// they fill the real screens so the layout is the one customers see. Anything not listed answers "not found",
// which the screens show as empty.
import { previewState } from "@/utils/previewMode";

type Row = Record<string, unknown>;
const now=Date.now(),iso=d=>new Date(now-d*864e5).toISOString();
const campaigns=Array.from({length:6},(_,i)=>({id:'c'+i,name:['December offers','Payment reminder','New branch opening','Customer survey','Holiday hours','Stock arrival'][i],type:'sms',campaign_type:'sms',campaign_type_display:'SMS',status:['completed','running','draft','completed','scheduled','failed'][i],status_display:['Completed','Running','Draft','Completed','Scheduled','Failed'][i],message_text:'Hello {{name}}, our shop is open until 8pm this week.',sent:1200-i*100,sent_count:1200-i*100,delivered:1150-i*100,delivered_count:1150-i*100,failed_count:20,opened:0,read_count:0,progress:100-i*10,progress_percentage:100-i*10,total_recipients:1200,estimated_cost:0,actual_cost:0,created_at:iso(i),created_at_human:i+' days ago',updated_at:iso(i),target_segments:[],target_contacts:[]}));
const contacts=Array.from({length:25},(_,i)=>({id:'k'+i,name:['Asha Mushi','John Komba','Neema Paul','Baraka Said','Zawadi Ally'][i%5]+' '+(i+1),phone_e164:'+2557120001'+String(i).padStart(2,'0'),email:i%3?'':'c'+i+'@example.com',is_active:true,is_opted_in:i%4!==0,tags:i%2?['retail']:[],attributes:{},created_at:iso(i),updated_at:iso(i)}));
const msgs=Array.from({length:20},(_,i)=>({id:'s'+i,status:['sent','delivered','failed','scheduled'][i%4],message:'Hello, your order '+(1000+i)+' is ready for collection.',recipient_number:contacts[i].phone_e164,contact_name:contacts[i].name,contact_phone:contacts[i].phone_e164,sender_name:'EXAMPLE',provider_name:null,error_code:null,error_message:i%4==2?'Number not reachable':null,cost_amount:'1',cost_currency:'TZS',sent_at:iso(i),delivered_at:iso(i),failed_at:null,scheduled_at:iso(-2),created_at:iso(i)}));
const templates=Array.from({length:6},(_,i)=>({id:'t'+i,name:'Template '+(i+1),category:'utility',category_display:'Utility',language:'en',language_display:'English',channel:'sms',channel_display:'SMS',body_text:'Hello {{name}}, your balance is {{amount}}.',preview_text:'Hello',variables:['name','amount'],variables_count:2,status:'approved',status_display:'Approved',approved:true,approval_status:'approved',is_favorite:i<2,usage_count:i*4,last_used_display:'Today',created_at:iso(i),updated_at:iso(i)}));
const senders=[{id:'x1',sender_id:'EXAMPLE',sender_name:'EXAMPLE',requested_sender_id:'EXAMPLE',status:'approved',sample_content:'Hi',created_at:iso(20),updated_at:iso(20),is_default:true},{id:'x2',sender_id:'ETRADERS',sender_name:'ETRADERS',requested_sender_id:'ETRADERS',status:'pending',sample_content:'Hi',created_at:iso(2),updated_at:iso(2)}];
const ok=(data,x={})=>({success:true,data,...x});const page=r=>({count:r.length,next:null,previous:null,results:r});
export function answer(p:string){const has=s=>p.includes(s);
if(has('/auth/profile'))return previewState()?.user;
if(has('/dashboard/metrics'))return ok({total_messages:{value:18240,description:'Last 30 days'},active_contacts:{value:2310,description:'Engaged this month'},campaign_success:{value:96,unit:'%',description:''},current_credits:{value:4820,description:'Available SMS credits'},senderId:{value:1,description:''}});
if(has('/dashboard/overview'))return ok({metrics:{},recent_campaigns:campaigns,message_stats:{},personal_usage:{}});
if(has('/activity/recent'))return ok({activities:campaigns.slice(0,4).map((c,i)=>({id:c.id,type:'campaign_completed',title:c.name,description:c.sent+' messages sent',timestamp:c.created_at,time_ago:i+1+'h ago',is_live:false,metadata:{}})),has_more:false,total_count:4,live_count:0});
if(has('/performance/overview'))return ok({metrics:{total_messages:18240,delivery_rate:96.4,response_rate:0,active_conversations:0,campaign_success_rate:96},charts:{message_volume:{labels:['Mon','Tue','Wed'],data:[10,20,15]},delivery_trends:{labels:[],data:[]}}});
if(has('/sender')&&has('default'))return ok({sender_id:'EXAMPLE'});
if(has('/sender'))return {...ok(senders),...page(senders),data:senders,sender_ids:senders};
if(has('/billing/features'))return ok({team_inbox:true});
if(has('/billing/coming-soon'))return ok({});
if(has('/purchase/history')||has('/purchases'))return ok({purchases:[],pagination:{},summary:{}},page([]));
if(has('/packages')){const k=([['Lite',5000,18],['Standard',50000,16],['Pro',250000,14]] as [string,number,number][]).map(([n,c,u],i)=>({id:'p'+i,name:n,package_type:n.toLowerCase(),credits:c,unit_price:u,price:c*u,is_popular:i==1,is_active:true,features:[],savings_percentage:0}));return {...page(k),success:true,data:k}}
if(has('/balance'))return ok({credits:4820,balance:4820,total_purchased:20000,total_used:15180});
if(has('/campaigns/statistics')||has('/campaigns/summary'))return ok({overview:{},total:6});
if(/voice\/campaigns\/$/.test(p))return voice(p);if(/\/campaigns\/$/.test(p))return page(campaigns);
if(has('/contacts/')&&has('stat'))return ok({total:2310,active:2200,opted_in:2000});
if(/\/contacts\/$/.test(p))return {...page(contacts),count:2310,success:true};
if(has('/segments'))return page([]);
if(/\/templates\/$/.test(p))return {count:6,next:null,previous:null,results:{templates,filter_options:{categories:[],languages:[],channels:[],statuses:[]},total_count:6}};
if(has('/sms/messages'))return ok({count:msgs.length,results:msgs,next:null,previous:null},{count:msgs.length,results:msgs});
if(has('/notifications/recent')||has('/notifications/real'))return {success:true,notifications:[],unread_count:0};
if(has('/unread'))return {success:true,unread_count:0};
if(has('/preferences'))return ok({theme:'light',language:'en'});
if(/analytics\/access/.test(p))return {voice:true,reporting:true,role:'admin'};

return voice(p);
}
const isoH=h=>new Date(Date.now()-h*36e5).toISOString();
const nm=['Asha Mushi','John Komba','Neema Paul','Baraka Said','Zawadi Ally','','Grace Mwakyusa Kilimanjaro','Hassan Omari'];
const mkA=(i)=>({id:'a'+i,name:['Rehema Juma','Peter Massawe','Fatma Khamis Abdallah','Daniel Shayo'][i%4],user:i,email:['rehema','peter','fatma.abdallah','daniel'][i%4]+'@example.com',role:i?'agent':'supervisor',phone_number:'+25571300000'+i,extension:'10'+i,department:'Sales',audio_mode:'both',is_active:i!=3,status:['available','busy','away','offline'][i%4],live_state:['available','on_call','away','disabled'][i%4],status_changed_at:isoH(1),teams:[{id:'t1',name:'Sales'},{id:'t2',name:'Support'}].slice(0,1+i%2)});
const mkC=i=>{const o=['answered','missed','voicemail','answered','abandoned'][i%5],a=o=='answered';return{id:'c'+i,direction:i%3?'inbound':'outbound',contact_name:nm[i%8],from_number:'+2557120001'+(10+i),to_number:'+255659000111',agent:a?mkA(i%4):null,team:{id:'t1',name:'Sales'},status:'completed',provider_status:'completed',started_at:isoH(i*3+1),answered_at:a?isoH(i*3+1):null,duration_seconds:a?95+i*20:0,notes_count:i%3,outcome:a?'resolved':'',call_outcome:o,agent_name:a?mkA(i%4).name:'',ring_seconds:12,connected_seconds:a?90+i*20:0,attempts_count:1,recording:a?{id:'r'+i,storage_path:'x',duration_seconds:90+i*20}:null}};
const R=(n,f)=>Array.from({length:n},(_,i)=>f(i));const pg=r=>({count:r.length,next:null,previous:null,results:r});
function voice(p){const e=x=>p.endsWith(x);
if(e('/voice/calls/'))return pg(R(20,mkC));
if(e('/call-center/agents/'))return R(4,mkA);if(e('/voice/agents/'))return R(4,i=>({...mkA(i),is_available:true}));
if(e('/call-center/teams/'))return R(3,i=>({id:'t'+i,name:['Sales','Support','Billing and accounts'][i],description:'Handles new customers',extension:'20'+i,routing_strategy:'round_robin',ring_timeout_seconds:25,working_hours:{days:[0,1,2,3,4],start:'08:00',end:'17:00'},timezone:'Africa/Dar_es_Salaam',after_hours_action:'voicemail',after_hours_message:'',overflow_team:null,queue_enabled:true,members:R(3,k=>({id:'a'+k,name:mkA(k).name,status:mkA(k).status})),is_active:true}));
if(e('/missed-calls/summary/'))return{needs_attention:12,new:9,overdue:4,scheduled:2,abandoned:3,today:5,voicemail_with_message:3};
if(e('/missed-calls/'))return pg(R(12,i=>({id:'m'+i,call:'c'+i,caller_number:'+2557120001'+(10+i),caller_name:nm[i%8],team:'t1',team_name:'Sales',status:['new','assigned','scheduled','called_back'][i%4],assigned_to:i%4==1?'a1':null,assigned_to_name:i%4==1?'Peter Massawe':'',callback_attempts:i%3,last_attempt_at:null,resolved_at:null,notes:'',call_started_at:isoH(i*5+1),created_at:isoH(i*5+1),voicemail:null,callback_at:i%4==2?isoH(-3):null,is_overdue:i%3==0,call_outcome:['missed','voicemail','abandoned'][i%3],repeat_count:1+i%3,waited_seconds:20+i,last_followup_at:null,group:null})));
if(e('/voice/accounts/'))return R(3,i=>({id:'n'+i,active_flow:i?null:'f0',active_flow_detail:i?null:{id:'f0',name:'Main menu',status:'published'},webhook_url:null,livekit_callback:null,display_name:['Head office','Arusha branch','Mwanza branch'][i],phone_number:'+25565900011'+i,connected:i!=2,always_record_calls:true,reject_inbound_without_flow:false,is_active:true}));
if(e('/voice/available-numbers/'))return[];
if(e('/ivr/prompts/'))return R(5,i=>({id:'p'+i,name:['Welcome','After hours','Holiday closing message','Queue music','Goodbye'][i],kind:i==3?'audio':'text',text:i==3?'':'Karibu Example Traders. Bonyeza moja kwa mauzo, mbili kwa huduma kwa wateja.',voice:'sw-KE-Chirp3-HD-Aoede',audio_url:'',mime_type:'audio/mpeg',size_bytes:120000,duration_seconds:14,created_at:isoH(40),updated_at:isoH(20),external_url:''}));
if(e('/ivr/voices/'))return[];
if(e('/voice/ivr/'))return R(3,i=>({id:'f'+i,name:['Main menu','After hours','Holiday campaign survey'][i],status:i?'draft':'published',language:'sw',description:'',node_count:7,updated_at:isoH(i*20),created_at:isoH(90),current_version:1,voice_accounts:[]}));
if(e('/voice/recordings/'))return pg(R(12,i=>({id:'r'+i,call:mkC(i*5),storage_backend:'gcs',storage_path:'x.mp3',duration_seconds:80+i*13,created_at:isoH(i*4),size_bytes:1e6})));
if(/voice\/campaigns\/$/.test(p))return R(3,i=>({id:'v'+i,name:['Holiday hours','Payment reminder','Survey'][i],status:['running','draft','completed'][i],mode:'announcement',total_recipients:400,eligible_recipients:390,estimated_cost:'12000',estimated_currency:'TZS',consent_attested:true,message_template_id:null,stats:{answered:120,completed:200}}));
return undefined}
