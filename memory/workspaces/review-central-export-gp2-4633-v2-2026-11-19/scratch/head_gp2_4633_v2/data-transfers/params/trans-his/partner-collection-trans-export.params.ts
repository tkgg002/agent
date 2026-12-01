// data-transfers/params/trans-his/partner-collection-trans-export.params.ts
import {
    IsDateString,
    IsIn,
    IsNotEmpty,
    IsOptional,
    IsString,
    MinLength,
    Validate,
    ValidatorConstraint,
    ValidatorConstraintInterface,
    ValidationArguments
} from "class-validator";
import moment from "moment";
import { MAX_DAYS_EXPORT } from "../../../utils/constants";

@ValidatorConstraint({ name: "ExceedDateRangePartnerCollectionTrans", async: false })
class ExceedDateRangeValidator implements ValidatorConstraintInterface {
    public validate(value: any, args: ValidationArguments) {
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

/** Filters of UC02.R03 (Giao dịch thu hộ thanh toán), same names as GET /ops/collection-disbursement/collections */
export class PartnerCollectionTransExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional() @IsString() public transId?: string;
    // At least 3 characters: a shorter pattern scans too much of payment-bills / trans-his (same as the orders export)
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public merchantTransId?: string;
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public merchantEmail?: string;
    @IsOptional() @IsString() public status?: string; // e.g. "SUCCESS,FAILED"

    @IsOptional()
    @IsString()
    @IsIn(["MERCHANT", "USER"], { message: "PARAMS_INVALID_FORMAT" })
    public payeeType?: string;

    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public payeeCode?: string;
    @IsOptional() @IsString() public serviceCode?: string;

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
