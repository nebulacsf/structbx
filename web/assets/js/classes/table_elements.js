import { ColumnType } from '../constants/column_types.js';
import { ifUndefined } from '../core/utils.js';

export class TableElements
{
    constructor(element_type, data, table_identifier)
    {
        this.element_type = element_type;
        this.data = data;
        this.table_identifier = table_identifier;
    }
    Get_()
    {
        let return_element;
        switch(this.element_type)
        {
            case ColumnType.Text:
            {
                return_element = this.Text_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.length, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.LongText:
            {
                return_element = this.LongText_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.length, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.IntNumber:
            {
                return_element = this.IntNumber_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.length, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.DecimalNumber:
            {
                return_element = this.DecimalNumber_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.length, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.Date:
            {
                return_element = this.Date_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.Time:
            {
                return_element = this.Time_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.File:
            {
                return_element = this.File_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.Image:
            {
                return_element = this.Image_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.Selection:
            {
                return_element = this.Selection_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                );
                break;
            }
            case ColumnType.User:
            {
                return_element = this.User_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                );
                break;
            }
            case ColumnType.CreatedDate:
            case ColumnType.UpdatedDate:
            {
                // Auto-managed date columns are rendered as dates and never as
                // free text, even though their value comes from the database.
                return_element = this.Date_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
            case ColumnType.CurrentUser:
            {
                return_element = this.User_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.required, "")
                );
                break;
            }
            default:
            {
                return_element = this.Text_
                (
                    ifUndefined(this.data.identifier, "")
                    ,ifUndefined(this.data.length, "")
                    ,ifUndefined(this.data.required, "")
                    ,ifUndefined(this.data.value, "")
                );
                break;
            }
        }

        return return_element;
    }
    GetIcon_(white = false)
    {
        let return_element;
        switch(this.element_type)
        {
            case ColumnType.Text:
            {
                return_element = '<i class="bi bi-fonts';
                break;
            }
            case ColumnType.LongText:
            {
                return_element = '<i class="bi bi-textarea-resize';
                break;
            }
            case ColumnType.IntNumber:
            {
                return_element = '<i class="bi bi-sort-numeric-up';
                break;
            }
            case ColumnType.DecimalNumber:
            {
                return_element = '<i class="bi bi-sort-numeric-up';
                break;
            }
            case ColumnType.Date:
            {
                return_element = '<i class="bi bi-calendar-event';
                break;
            }
            case ColumnType.Time:
            {
                return_element = '<i class="bi bi-clock';
                break;
            }
            case ColumnType.File:
            {
                return_element = '<i class="bi bi-file-earmark';
                break;
            }
            case ColumnType.Image:
            {
                return_element = '<i class="bi bi-image';
                break;
            }
            case ColumnType.Selection:
            {
                return_element = '<i class="bi bi-hand-index';
                break;
            }
            case ColumnType.User:
            {
                return_element = '<i class="bi bi-people';
                break;
            }
            case ColumnType.CurrentUser:
            {
                return_element = '<i class="bi bi-person';
                break;
            }
            case ColumnType.CreatedDate:
            {
                return_element = '<i class="bi bi-calendar-plus';
                break;
            }
            case ColumnType.UpdatedDate:
            {
                return_element = '<i class="bi bi-calendar-check';
                break;
            }
            default:
            {
                return_element = '<i class="bi bi-fonts';
                break;
            }
        }
        if(white)
            return_element += ' me-2 text-white"></i>';
        else
            return_element += ' me-2 text-secondary"></i>';

        return return_element;
    }
    Text_(identifier, length, required, value)
    {
        return `
            <td scope="row">
                <input class="form-control" type="text" name="${identifier}" maxlength="${length}" 
                ${required == '1' ? 'required' : ''} value="${value}"/>
            </td>
        `;
    }
    LongText_(identifier, length, required, value)
    {
        return `
            <td scope="row">
                <textarea class="form-control" name="${identifier}" maxlength="${length}" 
                ${required == '1' ? 'required' : ''}>${value}</textarea>
            </td>
        `;
    }
    IntNumber_(identifier, length, required, value)
    {
        return `
            <td scope="row">
                <input class="form-control" type="number" name="${identifier}" maxlength="${length}"
                ${required == '1' ? 'required' : ''} value="${value}"/>
            </td>
        `;
    }
    DecimalNumber_(identifier, length, required, value)
    {
        let length_array = length.split(',');
        let maxlength = "";
        let step_l = 1;
        let step = "0.1";
        if(length_array[0] != undefined)
            maxlength = length_array[0];

        if(length_array[1] != undefined)
            step_l = length_array[1];

        try
        {
            let p = Math.pow(10, step_l);
            step = 1/p;
        }
        catch(error)
        {
            step = "0.1";
        }

        return `
            <td scope="row">
                <input class="form-control" type="number" name="${identifier}" maxlength="${maxlength}" 
                ${required == '1' ? 'required' : ''} value="${value}" step="${step}"/>
            </td>
        `;
    }
    Date_(identifier, required, value)
    {
        // The input[type=date] only accepts "YYYY-MM-DD". DateTime values are
        // reduced to the day part and anything unusable becomes an empty value
        // instead of the literal "NaN-NaN-NaN".
        const date = (typeof value === 'string' && value !== '') ? new Date(value) : null;
        if(date && !Number.isNaN(date.getTime()))
        {
            let day = ("0" + date.getDate()).slice(-2);
            let month = ("0" + (date.getMonth() + 1)).slice(-2);
            value = date.getFullYear() + "-" + month + "-" + day;
        }
        else
        {
            value = "";
        }

        return `
            <td scope="row">
                <input class="form-control" type="date" name="${identifier}" 
                ${required == '1' ? 'required' : ''} value="${value}"/>
            </td>
        `;
    }
    Time_(identifier, required, value)
    {
        return `
            <td scope="row">
                <input class="form-control" type="time" name="${identifier}" 
                ${required == '1' ? 'required' : ''} value="${value}"/>
            </td>
        `;
    }
    File_(identifier, required, value)
    {
        let result = `
            <td scope="row">
                <input class="form-control" type="file" name="${identifier}" 
                ${required == '1' ? 'required' : ''}/>
        `;
        if(value != undefined && value != '')
        {
            result += `
                <a class="link mt-2" target="_blank" href="/api/tables/data/file/read?filepath=${value}&table-identifier=${this.table_identifier}">${window.structbxI18n ? window.structbxI18n.t('table_elements.view') : 'View'}</a>
                <td>
            `;
        }
        else
            result += '</td>';

        return result;
    }
    Image_(identifier, required, value)
    {
        let result = `
            <td scope="row">
                <input class="form-control" type="file" name="${identifier}" 
                    ${required == '1' ? 'required' : ''}/>
        `;
        if(value != undefined && value != '')
        {
            result += `
                    <a class="link mt-2" target="_blank" href="/api/tables/data/file/read?filepath=${value}&table-identifier=${this.table_identifier}">
                        <img class="" src="/api/tables/data/file/read?filepath=${value}&table-identifier=${this.table_identifier}" alt="${value}" width="100px">
                    </a>
                </td>`;
        }
        else
            result += '</td>';

        return result;
    }
    Selection_(identifier, required)
    {
        return `
            <td scope="row">
                <select class="form-select" name="${identifier}" ${required == '1' ? 'required' : ''}>
                </select>
            </td>
        `;
    }
    User_(identifier, required)
    {
        return `
            <td scope="row">
                <select class="form-select" name="${identifier}" ${required == '1' ? 'required' : ''}>
                </select>
            </td>
        `;
    }
}