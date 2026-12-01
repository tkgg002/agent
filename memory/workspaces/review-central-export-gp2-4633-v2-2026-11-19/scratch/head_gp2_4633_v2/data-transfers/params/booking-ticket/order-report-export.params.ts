import { IsDateString, IsOptional, IsString, IsNotEmpty } from "class-validator";

export class OrderReportExportParams {
    @IsOptional()
    @IsDateString()
    public inDay?: string;

    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    public statusCode?: string;

    @IsOptional()
    @IsString()
    public orderId?: string;

    @IsOptional()
    @IsString()
    public ticketName?: string;

    @IsOptional()
    @IsString()
    public ticketPhone?: string;

    @IsOptional()
    @IsString()
    public transId?: string;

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
