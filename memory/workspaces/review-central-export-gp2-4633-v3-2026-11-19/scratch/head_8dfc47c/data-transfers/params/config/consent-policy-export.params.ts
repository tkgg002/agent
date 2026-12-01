import { IsIn, IsOptional, IsString, MinLength } from "class-validator";
import {
    CONSENT_POLICY_KEYWORD_MIN_LEN,
    CONSENT_POLICY_STAGE_LIST,
    CONSENT_POLICY_STATUS_LIST
} from "../../../utils/constants";

// Same params as config-service getConsentPolicyList (minus paging)
export class ConsentPolicyExportParams {
    @IsOptional()
    @IsString()
    public owner?: string;

    @IsOptional()
    @IsString()
    public type?: string;

    @IsOptional()
    @IsIn(CONSENT_POLICY_STATUS_LIST.map(x => x.value), { message: "PARAMS_INVALID_FORMAT" })
    public status?: string;

    @IsOptional()
    @IsIn(CONSENT_POLICY_STAGE_LIST.map(x => x.value), { message: "PARAMS_INVALID_FORMAT" })
    public stage?: string;

    @IsOptional()
    @IsString()
    public version?: string;

    @IsOptional()
    @IsString()
    @MinLength(CONSENT_POLICY_KEYWORD_MIN_LEN, { message: "PARAMS_INVALID_FORMAT" })
    public keyword?: string;

    @IsOptional()
    public rootOnly?: boolean | string;

    @IsOptional()
    @IsString()
    public dateFr?: string;

    @IsOptional()
    @IsString()
    public dateTo?: string;

    @IsOptional()
    @IsString()
    public effectiveDateFr?: string;

    @IsOptional()
    @IsString()
    public effectiveDateTo?: string;

    @IsOptional()
    @IsString()
    public sortBy?: string;

    @IsOptional()
    public sortType?: string | number;
}
