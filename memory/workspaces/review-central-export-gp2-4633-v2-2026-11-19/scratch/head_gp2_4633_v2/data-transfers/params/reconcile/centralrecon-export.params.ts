import {
    IsOptional,
    IsString,
    IsNumber,
    IsDateString,
    Validate,
    ValidatorConstraint,
    ValidatorConstraintInterface,
    ValidationArguments,
    MinLength
} from "class-validator";

@ValidatorConstraint({ name: "RequireOneDateRange", async: false })
class RequireOneDateRangeValidator implements ValidatorConstraintInterface {

    public validate(value: any, args: ValidationArguments) {
        const params = args.object as any;
        const hasTransactionRange = !!params.transactionCreatedAtFr && !!params.transactionCreatedAtTo;
        const hasUpdatedRange = !!params.updatedAtFr && !!params.updatedAtTo;
        return hasTransactionRange || hasUpdatedRange;
    }

    public defaultMessage(args: ValidationArguments) {
        return "ERR_DATE_REQUIRED_FOR_CENTRALRECON_EXPORT";
    }
}

export class CentralReconExportParams {
    @IsOptional()
    @IsString()
    public goopayCode?: string;

    @IsOptional()
    @IsString()
    public referenceCode?: string;

    @IsOptional()
    @IsString()
    public partnerId?: string;

    @IsOptional()
    @IsString()
    public reconcileStatus?: string;

    @IsOptional()
    @IsString()
    public userWalletPhone?: string;

    @IsOptional()
    @IsString()
    public partnerServiceType?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public transactionPartnerId?: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public transactionCreatedAtFr?: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public transactionCreatedAtTo?: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public updatedAtFr?: string;

    @IsOptional()
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public updatedAtTo?: string;

    @IsOptional()
    @IsString()
    public connector?: string;

    @IsOptional()
    @IsString()
    public transactionType?: string;

    @IsOptional()
    @IsString()
    public channelId?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public merchantCode?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public merchantTransactionId?: string;

    @IsOptional()
    @Validate(RequireOneDateRangeValidator)
    public get dateRangeCheck(): boolean {
        return true;
    }
}
