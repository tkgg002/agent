import { IsDateString, IsNotEmpty, IsOptional, IsNumber, IsString } from "class-validator";

export class StatisticTicketReportExportParams {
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
    @IsNumber()
    public pageIndex?: number;

    @IsOptional()
    @IsNumber()
    public pageSize?: number;

    @IsOptional()
    @IsString()
    public sortBy?: string;

    @IsOptional()
    @IsString()
    public sortType?: string;
}
