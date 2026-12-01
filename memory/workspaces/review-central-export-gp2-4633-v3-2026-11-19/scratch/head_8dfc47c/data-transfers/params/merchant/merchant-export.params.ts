import { IsDateString, IsNotEmpty, IsOptional, IsString, IsBoolean } from "class-validator";

export class MerchantExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    public name?: string;

    @IsOptional()
    @IsString()
    public userId?: string;

    @IsOptional()
    @IsString()
    public merchantCode?: string;

    @IsOptional()
    @IsString()
    public merchantType?: string;

    @IsOptional()
    @IsString()
    public merchantEmail?: string;

    @IsOptional()
    @IsString()
    public taxCode?: string;

    @IsOptional()
    @IsString()
    public businessLine?: string;

    @IsOptional()
    @IsBoolean()
    public isActive?: boolean;

    @IsOptional()
    @IsString()
    public createdBy?: string;

    @IsOptional()
    @IsString()
    public lastUpdatedBy?: string;

    @IsOptional()
    @IsString()
    public sortBy?: string;

    @IsOptional()
    @IsString()
    public sortType?: string;
}
