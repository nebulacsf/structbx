import { Request } from '../core/http.js';

export class Table{
    // The state is optional: without it the endpoint hides the archived tables,
    // which is what every existing caller expects.
    async readAll(state){
        const query = state ? `?state=${encodeURIComponent(state)}` : '';
        return await new Request(`/api/tables/read${query}`).Exec_();
    }
    async read(identifier){
        return await new Request(`/api/tables/read/identifier?identifier=${identifier}`).Exec_();
    }
    async add(name, description){
        // Data collection
        const data = new FormData();
        data.append('name', name);
        data.append('description', description);

        return await new Request("/api/tables/add", "POST", data, false).Exec_();
    }
    async modify(identifier, name, public_form, description, id_column_display, state, date_format){
        const data = new FormData();
        data.append('identifier', identifier);
        data.append('name', name);
        data.append('public_form', public_form);
        data.append('description', description);
        data.append('id_column_display', id_column_display);
        data.append('state', state);
        if(date_format != undefined) data.append('date_format', date_format);

        return await new Request("/api/tables/modify", "PUT", data, false).Exec_();
    }
    async duplicate(source_identifier, name){
        const data = new FormData();
        data.append('source-identifier', source_identifier);
        data.append('name', name);

        return await new Request("/api/tables/duplicate", "POST", data, false).Exec_();
    }
    async delete(identifier){
        return await new Request(`/api/tables/delete?identifier=${identifier}`, "DEL").Exec_();
    }
    async restore(identifier){
        const data = new FormData();
        data.append('identifier', identifier);

        return await new Request("/api/tables/restore", "PUT", data, false).Exec_();
    }
    async purge(identifier){
        return await new Request(`/api/tables/purge?identifier=${identifier}`, "DEL").Exec_();
    }
    // Deleted tables of the active database. They are hidden from every other
    // listing, so this is the only route back besides the restore endpoint.
    async readTrashElements(){
        return await new Request("/api/tables/trash/elements/read").Exec_();
    }
}