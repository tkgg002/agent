import {
    IsString,
    IsNotEmpty,
    IsOptional,
    IsDateString,
    Validate,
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
        if (!params.sentFrom || !params.sentTo) {
            return false;
        }
        const dateFrTemp = moment(new Date(params.sentFrom), "YYYY-MM-DD");
        const dateToTemp = moment(new Date(params.sentTo), "YYYY-MM-DD");
        const dateDiff = moment.duration(dateToTemp.diff(dateFrTemp)).asDays();
        return dateDiff <= MAX_DAYS_EXPORT;
    }

    public defaultMessage(args: ValidationArguments) {
        return "EXCEED_DATE_RANGE_EXPORT";
    }
}

export class IDExpiredNotificationLogExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public sentFrom: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public sentTo: string;

    @IsOptional() @IsString() public sentStatus?: string;
    @IsOptional() @IsString() public type?: string;
    @IsOptional() @IsString() public phone?: string;
    @IsOptional() @IsDateString({}, { message: "ERR_INVALID_DATE" }) public expiredAtFrom?: string;
    @IsOptional() @IsDateString({}, { message: "ERR_INVALID_DATE" }) public expiredAtTo?: string;

    @IsOptional() @IsString() public sortBy?: string;
    @IsOptional() @IsString() public sortType?: string;

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRangeCheck(): boolean {
        return true;
    }
}
