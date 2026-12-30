import { Request } from '../core/http.js';

export class TableColumn{
    async read(table_identifier, view_identifier){
        return await new Request(`/api/tables/columns/read?table-identifier=${table_identifier}&view-identifier=${view_identifier}`).Exec_();
    }
    async readByIdentifier(identifier, table_identifier){
        return await new Request(`/api/tables/columns/read/identifier?identifier=${identifier}&table-identifier=${table_identifier}`).Exec_();
    }
    async add(table_identifier, name, column_type, description, required, default_value, link_to, multiple = "", options = ""){
        let data = new FormData();
        data.append("table-identifier", table_identifier);
        data.append("name", name);
        data.append("column_type", column_type);
        data.append("description", description);
        data.append("required", required);
        data.append("default_value", default_value);
        data.append("link_to", link_to);
        data.append("multiple", multiple);
        data.append("options", options);
        return await new Request("/api/tables/columns/add", "POST", data, false).Exec_();
    }
    async modify(identifier, table_identifier, name, column_type, description, required, default_value, link_to, multiple = "", options = "", create_records = false){
        let data = new FormData();
        data.append("identifier", identifier);
        data.append("table-identifier", table_identifier);
        data.append("name", name);
        data.append("column_type", column_type);
        data.append("description", description);
        data.append("required", required);
        data.append("default_value", default_value);
        data.append("link_to", link_to);
        data.append("multiple", multiple);
        data.append("options", options);
        if(create_records)
            data.append("create_records", "1");
        return await new Request("/api/tables/columns/modify", "PUT", data, false).Exec_();
    }
    async modifyVisible(identifier, view_identifier, visible){
        let data = new FormData();
        data.append('identifier', identifier);
        data.append('view-identifier', view_identifier);
        data.append('visible', visible);

        return await new Request("/api/tables/columns/visible/modify", "PUT", data, false).Exec_();
    }
    async modifyPosition(identifier, view_identifier, columnPrev, columnNext){
        let data = new FormData();
        data.append('identifier', identifier);
        data.append('view-identifier', view_identifier);
        if(columnPrev != undefined)
            data.append('columnPrev', columnPrev);
        if(columnNext != undefined)
            data.append('columnNext', columnNext);

        return await new Request("/api/tables/columns/position/modify", "PUT", data, false).Exec_();
    }
    async delete(identifier, table_identifier){
        return await new Request(`/api/tables/columns/delete?identifier=${identifier}&table-identifier=${table_identifier}`, "DEL").Exec_();
    }
    // Deleted columns of the active database. An empty table-identifier lists
    // the columns of every table, deleted ones included.
    async readTrash(table_identifier = ''){
        const query = table_identifier ? `?table-identifier=${table_identifier}` : '';
        return await new Request(`/api/tables/columns/trash/read${query}`).Exec_();
    }
    async restore(identifier, table_identifier){
        const data = new FormData();
        data.append('identifier', identifier);
        data.append('table-identifier', table_identifier);

        return await new Request("/api/tables/columns/restore", "PUT", data, false).Exec_();
    }
    async purge(identifier, table_identifier){
        return await new Request(`/api/tables/columns/purge?identifier=${identifier}&table-identifier=${table_identifier}`, "DEL").Exec_();
    }
}