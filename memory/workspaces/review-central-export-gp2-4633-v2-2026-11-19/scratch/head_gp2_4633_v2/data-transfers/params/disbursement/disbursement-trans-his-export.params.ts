import { IsDateString, IsOptional, IsString, IsNotEmpty } from "class-validator";

export class DisbursementTransHisExportParams {
    @IsOptional()
    @IsString()
    public ticketName?: string;

    @IsOptional()
    @IsString()
    public ticketCode?: string;

    @IsOptional()
    @IsString()
    public legacyNumber?: string;

    @IsOptional()
    @IsString()
    public expenseType?: string;

    @IsOptional()
    @IsString()
    public status?: string;

    @IsNotEmpty({ message: "ERR_CREATED_AT_FROM_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public createdAtFrom?: string;

    @IsNotEmpty({ message: "ERR_CREATED_AT_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public createdAtTo?: string;

    @IsOptional()
    @IsString()
    public sortBy?: string;

    @IsOptional()
    @IsString()
    public sortType?: string;
}
