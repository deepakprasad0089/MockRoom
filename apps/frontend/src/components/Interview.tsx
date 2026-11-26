import { useParams } from "react-router-dom";
import {useEffect} from "react"
export function Interview(){

   const  {interviewId} =useParams();
   return <div>
    Interview
   </div>
}

