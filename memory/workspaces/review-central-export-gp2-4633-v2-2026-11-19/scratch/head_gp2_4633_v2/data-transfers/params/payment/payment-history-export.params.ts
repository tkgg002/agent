import {
    IsString,
    IsNotEmpty,
    IsOptional,
    IsDateString,
    Validate,
    MinLength,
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

export class PaymentHistoryExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public merchantId?: string;
    @IsOptional() @IsString() public channelID?: string;
    @IsOptional() @IsString() public state?: string;
    @IsOptional() @IsString() public apiType?: string;
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public partnerCode?: string;
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public orderId?: string;
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public trackingId?: string;
    @IsOptional() @IsString() public connector?: string;
    @IsOptional() @IsString() public paymentBillId?: string;
    @IsOptional() @IsString() public serviceCode?: string;

    @IsOptional() @IsString() public bankCode?: string;
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public accountMerchant?: string;
    @IsOptional() @IsString() public transId?: string;
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public merchantTransId?: string;

    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public payerMerchantCode?: string;
    @IsOptional() @IsString() @MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public payeeMerchantCode?: string;

    @IsOptional() @IsString() public sortBy?: string;
    @IsOptional() @IsString() public sortType?: string;

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRangeCheck(): boolean {
        return true;
    }
}
