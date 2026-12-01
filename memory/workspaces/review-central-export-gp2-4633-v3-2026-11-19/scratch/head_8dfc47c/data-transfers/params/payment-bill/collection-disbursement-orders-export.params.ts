// data-transfers/params/payment-bill/collection-disbursement-orders-export.params.ts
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
import { MAX_DAYS_EXPORT, MAX_YEAR_DAYS_EXPORT } from "../../../utils/constants";

@ValidatorConstraint({ name: "ExceedDateRangeCollectionDisbursementOrders", async: false })
class ExceedDateRangeValidator implements ValidatorConstraintInterface {
    public validate(value: any, args: ValidationArguments) {
        const params = args.object as any;
        if (!params.dateFr || !params.dateTo) {
            return true;
        }
        const dateFr = moment(params.dateFr, "YYYY-MM-DD").startOf("day");
        const dateTo = moment(params.dateTo, "YYYY-MM-DD").startOf("day");
        const dateCurrent = moment().startOf("day");
        if (dateCurrent.diff(dateFr, "days") > MAX_YEAR_DAYS_EXPORT) {
            return false;
        }
        return dateTo.diff(dateFr, "days") <= MAX_DAYS_EXPORT;
    }

    public defaultMessage(args: ValidationArguments) {
        const params = args.object as any;
        const dateFr = moment(params.dateFr, "YYYY-MM-DD").startOf("day");
        const dateCurrent = moment().startOf("day");
        if (dateCurrent.diff(dateFr, "days") > MAX_YEAR_DAYS_EXPORT) {
            return "EXCEED_YEAR_RANGE_EXPORT";
        }
        return "EXCEED_DATE_RANGE_EXPORT";
    }
}

export class CollectionDisbursementOrdersExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public updatedFr?: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public updatedTo?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public orderId?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public merchantEmail?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public merchantCode?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public merchantTransId?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public partnerCode?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public payerMerchantCode?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public payeeMerchantCode?: string;

    @IsOptional()
    @IsString()
    public serviceCode?: string;

    @IsOptional()
    @IsString()
    public state?: string;

    @IsOptional()
    @IsString()
    public apiType?: string;

    @IsOptional()
    @IsString()
    public channelID?: string;

    @IsOptional()
    public merchantId?: any;

    @IsOptional()
    @IsString()
    public trackingId?: string;

    @IsOptional()
    @IsString()
    public holdingStep?: string;

    @IsOptional()
    @IsString()
    public isCapturedPayment?: string;

    @IsOptional()
    @IsString()
    @IsIn(["WALLET_USER", "MERCHANT", "USER"], { message: "PARAMS_INVALID_FORMAT" })
    public payerType?: string;

    @IsOptional()
    @IsString()
    @IsIn(["WALLET_USER", "MERCHANT", "USER"], { message: "PARAMS_INVALID_FORMAT" })
    public payeeType?: string;

    @IsOptional()
    @IsString()
    public sortBy?: string;

    @IsOptional()
    public sortType?: string | number;

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRuleCheck(): boolean {
        return true;
    }
}
