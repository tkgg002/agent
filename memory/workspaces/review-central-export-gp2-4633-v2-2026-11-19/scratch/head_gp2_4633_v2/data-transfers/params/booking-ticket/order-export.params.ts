import { IsDateString, IsNotEmpty, IsOptional, IsString } from "class-validator";

export class OrderExportParams {
    @IsOptional()
    @IsString()
    public statusCode?: string;

    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    public ticketName?: string;

    @IsOptional()
    @IsString()
    public ticketPhone?: string;

    @IsOptional()
    @IsString()
    public ticketContact?: string;

    @IsOptional()
    @IsString()
    public ticketPhoneContact?: string;

    @IsOptional()
    @IsString()
    public ticketCode?: string;
}
