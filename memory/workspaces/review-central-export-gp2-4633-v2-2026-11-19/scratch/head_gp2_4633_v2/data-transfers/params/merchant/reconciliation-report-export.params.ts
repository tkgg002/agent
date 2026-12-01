import {
    IsDateString,
    IsNotEmpty,
    IsOptional,
    IsString,
    Validate,
    IsBoolean,
    ValidatorConstraint,
    ValidatorConstraintInterface,
    ValidationArguments
} from "class-validator";
import moment from "moment";
import { MAX_DAYS_EXPORT } from "../../../utils/constants";

@ValidatorConstraint({ name: "ExceedDateRange", async: false })
class ExceedDateRangeValidator implements ValidatorConstraintInterface {
    public validate(value: any, args: ValidationArguments) {
        const params = args.object as any;
        if (!params.dateFr || !params.dateTo) {
            return true;
        }
        const dateFrTemp = moment(new Date(params.dateFr), "YYYY-MM-DD");
        const dateToTemp = moment(new Date(params.dateTo), "YYYY-MM-DD");
        const dateDiff = moment.duration(dateToTemp.diff(dateFrTemp)).asDays();
        return dateDiff <= MAX_DAYS_EXPORT;
    }

    public defaultMessage(args: ValidationArguments) {
        return "EXCEED_DATE_RANGE_EXPORT";
    }
}
export class ReconciliationReportExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    public code?: string;

    @IsOptional()
    @IsString()
    public state?: string;

    @IsOptional()
    @IsString()
    public merchantEmail?: string;

    @IsOptional()
    @IsBoolean()
    public reconciliationNegative?: boolean;

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRangeCheck(): boolean {
        return true;
    }
}
