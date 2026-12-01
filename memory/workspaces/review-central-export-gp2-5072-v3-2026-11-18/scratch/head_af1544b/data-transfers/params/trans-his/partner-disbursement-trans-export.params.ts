// data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts
import {
    IsDateString,
    IsIn,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
    Validate,
    ValidatorConstraint,
    ValidatorConstraintInterface
} from "class-validator";
import moment from "moment";
import { MAX_DAYS_EXPORT } from "../../../utils/constants";

@ValidatorConstraint({ name: "ExceedDateRangePartnerDisbursementTrans", async: false })
class ExceedDateRangeValidator implements ValidatorConstraintInterface {
    public validate(value: any, args: any) {
        const params = args.object as any;
        if (!params.dateFr || !params.dateTo) {
            return true;
        }
        const dateDiff = moment.duration(moment(new Date(params.dateTo)).diff(moment(new Date(params.dateFr)))).asDays();
        // dateTo before dateFr (negative) or an unparsable date (NaN) is rejected
        return dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT;
    }

    public defaultMessage() {
        return "EXCEED_DATE_RANGE_EXPORT";
    }
}

/** Filters of the screen Giao dịch chi hộ, same names as GET /ops/collection-disbursement/disbursements */
export class PartnerDisbursementTransExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional() @IsString() public transId?: string;
    // The Postgres source matches it with a regex that takes ASCII only: refuse the rest here instead of failing the job
    @IsOptional() @IsString() @Matches(/^[\x20-\x7e]*$/, { message: "PARAMS_INVALID_FORMAT" }) public merchantTransId?: string;
    @IsOptional() @IsString() public merchantEmail?: string;
    @IsOptional() @IsString() public status?: string; // e.g. "SUCCESS,FAILED"
    @IsOptional() @IsString() public serviceCode?: string;
    @IsOptional() @IsString() public channelId?: string;
    @IsOptional() @IsString() public connector?: string;

    @IsOptional()
    @IsString()
    @IsIn(["MERCHANT", "USER"], { message: "PARAMS_INVALID_FORMAT" })
    public payerType?: string;

    @IsOptional() @IsString() public payerCode?: string;
    @IsOptional() @IsString() public transactionType?: string;

    @IsOptional()
    public billId?: string | number;

    @IsOptional() @IsString() public sortBy?: string;
    @IsOptional() public sortType?: string | number; // "asc" | "desc" | "1" | "-1" | 1 | -1

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRangeCheck(): boolean {
        return true;
    }
}
