import { IsDateString, IsOptional, IsString, IsNumber, IsNotEmpty } from "class-validator";

export class DisbursementTicketExportParams {
    @IsOptional()
    @IsString()
    public ticketCode?: string;

    @IsOptional()
    @IsString()
    public ticketName?: string;

    @IsOptional()
    @IsString()
    public status?: string;

    @IsOptional()
    @IsString()
    public disbursementUnitId?: string;

    @IsOptional()
    @IsString()
    public transactionDescription?: string;

    @IsOptional()
    @IsString()
    public expenseType?: string;

    @IsOptional()
    @IsNumber()
    public totalExpense?: number;

    @IsOptional()
    @IsNumber()
    public totalAmount?: number;

    @IsNotEmpty({ message: "ERR_CREATED_AT_FROM_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public createdAtFrom?: string;

    @IsNotEmpty({ message: "ERR_CREATED_AT_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public createdAtTo?: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public updatedAtFrom?: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public updatedAtTo?: string;

    @IsOptional()
    @IsString()
    public sortBy?: string;

    @IsOptional()
    @IsString()
    public sortType?: string;
}
