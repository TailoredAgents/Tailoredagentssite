"use server";
import {requireDashboardContext} from "@/lib/dashboard/data";
import {CardError} from "@/lib/smart-cards/http";
import {ZodError} from "zod";
import {bookOutreach,outreachTimes} from "./bookings";

export async function getOutreachTimes(profile:string,day:string){
  return outreachTimes(await requireDashboardContext(),profile,day);
}
export async function bookOutreachAction(input:unknown){
  const c=await requireDashboardContext();
  try {return {id:await bookOutreach(c,input),error:""};}
  catch(e){
    if(e instanceof CardError || e instanceof ZodError)return {id:"",error:e instanceof CardError?e.message:"Review the appointment details."};
    throw e;
  }
}
