import {
    IsDateString,
    IsIn,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
    Validate,
    ValidatorConstraint,
    ValidatorConstraintInterface,
    ValidationArguments
} from "class-validator";
import moment from "moment";
import { MAX_DAYS_EXPORT, MAX_YEAR_DAYS_EXPORT } from "../../../utils/constants";
import { PayerType } from "../../../domain/queries/trans-his/partner-disbursement-trans.defined";

@ValidatorConstraint({ name: "ExceedDateRangePartnerDisbursementTrans", async: false })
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
        const days = dateTo.diff(dateFr, "days");
        return days >= 0 && days <= MAX_DAYS_EXPORT;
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

export class PartnerDisbursementTransExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    public transId?: string;

    @IsOptional()
    @IsString()
    @Matches(/^[\x20-\x7e]*$/, { message: "PARAMS_INVALID_FORMAT" })
    public merchantTransId?: string;

    @IsOptional()
    @IsString()
    public status?: string;

    @IsOptional()
    @IsString()
    public serviceCode?: string;

    @IsOptional()
    public billId?: string | number;

    @IsOptional()
    @IsString()
    public merchantEmail?: string;

    @IsOptional()
    @IsString()
    @IsIn(Object.values(PayerType), { message: "PARAMS_INVALID_FORMAT" })
    public payerType?: PayerType;

    @IsOptional()
    @IsString()
    public payerCode?: string;

    @IsOptional()
    @IsString()
    public channelId?: string;

    @IsOptional()
    @IsString()
    public connector?: string;

    @IsOptional()
    @IsString()
    public transactionType?: string;

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRuleCheck(): boolean {
        return true;
    }
}
