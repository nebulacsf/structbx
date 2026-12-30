import { Request } from '../core/http.js';

export class View{
    async readAll(table_identifier){
        return await new Request(`/api/tables/views/read?table-identifier=${table_identifier}`).Exec_();
    }
    async readByIdentifier(view_identifier, table_identifier){
        return await new Request(`/api/tables/views/read/identifier?identifier=${view_identifier}&table-identifier=${table_identifier}`).Exec_();
    }
    async add(view_name, table_identifier){
        const data = new FormData();
        data.append('name', view_name);
        data.append('table-identifier', table_identifier);

        return await new Request("/api/tables/views/add", "POST", data, false).Exec_();
    }
    async modify(view_name, view_identifier){
        const data = new FormData();
        data.append('name', view_name);
        data.append('identifier', view_identifier);

        return await new Request("/api/tables/views/modify", "PUT", data, false).Exec_();
    }
    async setDefault(view_identifier, table_identifier){
        const data = new FormData();
        data.append('view-identifier', view_identifier);
        data.append('table-identifier', table_identifier);

        return await new Request("/api/tables/views/default", "PUT", data, false).Exec_();
    }
    async delete(view_identifier){
        return await new Request(`/api/tables/views/delete?identifier=${view_identifier}`, "DEL").Exec_();
    }
    // Deleted views of the active database. An empty table-identifier lists the
    // views of every table, deleted ones included.
    async readTrash(table_identifier = ''){
        const query = table_identifier ? `?table-identifier=${table_identifier}` : '';
        return await new Request(`/api/tables/views/trash/read${query}`).Exec_();
    }
    async restore(view_identifier, table_identifier){
        const data = new FormData();
        data.append('identifier', view_identifier);
        data.append('table-identifier', table_identifier);

        return await new Request("/api/tables/views/restore", "PUT", data, false).Exec_();
    }
    async purge(view_identifier, table_identifier){
        return await new Request(`/api/tables/views/purge?identifier=${view_identifier}&table-identifier=${table_identifier}`, "DEL").Exec_();
    }
}