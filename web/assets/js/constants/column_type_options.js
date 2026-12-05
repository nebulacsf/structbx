import { ColumnType } from './column_types.js';

// Metadata of the column types offered by the column modals, in the order the
// user sees them. Declaring the label, the hint and the fallback together keeps
// the searchable list, the text of the trigger and the translations from drifting
// apart, and gives the controller a single place to seed the custom selector.
export const COLUMN_TYPE_OPTIONS = Object.freeze([
    {
        value: ColumnType.Text,
        labelKey: 'columns.type_text',
        hintKey: 'columns.type_text_hint',
        label: 'Text',
        hint: 'Short text of up to 500 characters.'
    },
    {
        value: ColumnType.LongText,
        labelKey: 'columns.type_long_text',
        hintKey: 'columns.type_long_text_hint',
        label: 'Long Text',
        hint: 'Long text without a fixed limit.'
    },
    {
        value: ColumnType.IntNumber,
        labelKey: 'columns.type_integer',
        hintKey: 'columns.type_integer_hint',
        label: 'Integer',
        hint: 'Whole number, without decimals.'
    },
    {
        value: ColumnType.DecimalNumber,
        labelKey: 'columns.type_decimal',
        hintKey: 'columns.type_decimal_hint',
        label: 'Decimal',
        hint: 'Number with decimals.'
    },
    {
        value: ColumnType.Date,
        labelKey: 'columns.type_date',
        hintKey: 'columns.type_date_hint',
        label: 'Date',
        hint: 'Calendar date, stored as YYYY-MM-DD.'
    },
    {
        value: ColumnType.Time,
        labelKey: 'columns.type_time',
        hintKey: 'columns.type_time_hint',
        label: 'Time',
        hint: 'Time of day, without a date.'
    },
    {
        value: ColumnType.Timestamp,
        labelKey: 'columns.type_timestamp',
        hintKey: 'columns.type_timestamp_hint',
        label: 'Date and time',
        hint: 'A date and a time together.'
    },
    {
        value: ColumnType.File,
        labelKey: 'columns.type_file',
        hintKey: 'columns.type_file_hint',
        label: 'File',
        hint: 'Keeps a file attached to the record.'
    },
    {
        value: ColumnType.Image,
        labelKey: 'columns.type_image',
        hintKey: 'columns.type_image_hint',
        label: 'Image',
        hint: 'Keeps an image and shows it in the record.'
    },
    {
        value: ColumnType.Selection,
        labelKey: 'columns.type_select',
        hintKey: 'columns.type_select_hint',
        label: 'Selection',
        hint: 'Values taken from records of another table.'
    },
    {
        value: ColumnType.SimpleSelection,
        labelKey: 'columns.type_simple_selection',
        hintKey: 'columns.type_simple_selection_hint',
        label: 'Simple Selection',
        hint: 'Fixed list of values defined in this column.'
    },
    {
        value: ColumnType.User,
        labelKey: 'columns.type_user',
        hintKey: 'columns.type_user_hint',
        label: 'User',
        hint: 'Links the record to a user of the instance.'
    },
    {
        value: ColumnType.CurrentUser,
        labelKey: 'columns.type_current_user',
        hintKey: 'columns.type_current_user_hint',
        label: 'Current User',
        hint: 'Written automatically with the user who saves the record.'
    },
    {
        value: ColumnType.CreatedDate,
        labelKey: 'columns.type_created_at',
        hintKey: 'columns.type_created_at_hint',
        label: 'Created At',
        hint: 'Written automatically when the record is created.'
    },
    {
        value: ColumnType.UpdatedDate,
        labelKey: 'columns.type_updated_at',
        hintKey: 'columns.type_updated_at_hint',
        label: 'Updated At',
        hint: 'Written automatically every time the record is updated.'
    }
]);
