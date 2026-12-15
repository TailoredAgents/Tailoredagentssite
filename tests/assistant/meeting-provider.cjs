// Preloaded only in disposable, separate worker processes. Reject every unrecognized request.
const target=new URL(process.env.DATABASE_URL);
if(!['localhost','127.0.0.1'].includes(target.hostname)||target.pathname!=='/ta_reporting_browser_test'||
 process.env.TA_AGENT_OPENAI_KEY!=='fake-meeting'||process.env.NODE_ENV==='production')throw Error('Local only');
const sid='ses_'+process.env.MEETING_REQUEST;
const analysis=process.env.TA_AGENT_ANALYSIS_BROWSER==='true';
const record=JSON.parse(process.env.TA_AGENT_MEETINGS)[0].meeting;
const step=process.env.MEETING_STEP;
const quote='Lena Park — I will send the revised quote on Thursday.';
globalThis.fetch=async(input,init)=>{
 const url=new URL(String(input)),path=url.pathname.replace('/v1/agents/sessions','');
 const body=init.body?JSON.parse(init.body):{};
 const session={id:sid,metadata:{ta_request:process.env.MEETING_REQUEST},
  environment:{type:'none'},agent:{model:analysis?'gpt-6.2-sol':'gpt-6.1-sol',multi_agent:{enabled:false}},
  spend_control:{limit:50,consumed:0},usage:{input_tokens:100,output_tokens:20},status:'idle',required_actions:[]};
 const page=(data)=>Response.json({object:'list',data,has_more:false,first_id:data[0].id,last_id:data.at(-1).id});
 if(step==='start'&&path===''&&body.metadata.ta_request===session.metadata.ta_request)return Response.json({...session,status:'in_progress'});
 if(step==='read'&&path==='/'+sid)return Response.json({...session,status:'requires_action',required_actions:[
  {type:'function_call',name:analysis?'read_meeting':'read_transcript',arguments:analysis?{id:record}:{},call_id:'read1',turn_id:'turn_1'}]});
 if(step==='read'&&path==='/'+sid+'/events'&&body.events[0].output.includes(quote))return new Response(null,{status:204});
 if(step==='answer'&&path==='/'+sid)return Response.json(session);
 if(step==='answer'&&path==='/'+sid+'/turns')return page([{id:'turn_1',status:'completed'}]);
 if(step==='answer'&&path==='/'+sid+'/turns/turn_1/items')return page([
  {type:'function_call_output',turn_id:'turn_1',call_id:'read1',status:'completed',id:'result1'},
  {type:'message',id:'message1',turn_id:'turn_1',status:'completed',role:'assistant',phase:'final_answer',
   content:[{type:'output_text',text:JSON.stringify(analysis?{answer:'Lena committed to Thursday.',citations:[{id:record,quote}]}:{finding:'commitment',quotes:[quote]})}]}]);
 if(step==='delete'&&init.method==='DELETE'&&path==='/'+sid)return Response.json({id:session.id,deleted:true});
 throw Error('Unexpected provider request');
};
