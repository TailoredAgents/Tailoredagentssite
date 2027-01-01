"use server";
import {requireDashboardContext} from "@/lib/dashboard/data";
import {CardError} from "@/lib/smart-cards/http";
import {SalesInputError} from "../sales/service";
import {z,ZodError} from "zod";
import {bookOutreach,outreachTimes} from "./bookings";

export async function getOutreachTimes(profile:string,day:string){
  return outreachTimes(await requireDashboardContext(),profile,day);
}
export async function bookOutreachAction(input:unknown){
  const c=await requireDashboardContext();
  try {
    z.object({revision:z.string().min(1),startsAt:z.iso.datetime(),endsAt:z.iso.datetime()}).parse(input);
    return {id:await bookOutreach(c,input),error:""};}
  catch(e){
    if(e instanceof CardError || e instanceof SalesInputError || e instanceof ZodError)return {id:"",error:e instanceof ZodError?"Review the appointment details.":e.message};
    throw e;
  }
}
