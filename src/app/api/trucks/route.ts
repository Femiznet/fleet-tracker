import { getCleanVehicles } from "@packages/features";
import { NextResponse } from "next/server";

export async function GET(){
    try{

        const vehicles = await getCleanVehicles();

        return NextResponse.json({
            ok: true, data: vehicles
        });

    } catch (error){
        console.error(`An error occured while querying hcl tracker.\n${error}`);
        
        return NextResponse.json({
            ok: false,
            message: "UNKNOWN_ERROR"
        });
    }

}