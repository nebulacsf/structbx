import { Request } from '../core/http.js';

export class Database{
    async current(){
        return await new Request("/api/databases/read/identifier").Exec_();
    }
    // The state is optional: without it the endpoint hides the archived
    // databases, which is what the sidebar and the header selector expect.
    async read(state){
        const query = state ? `?state=${encodeURIComponent(state)}` : '';
        return await new Request(`/api/databases/read${query}`).Exec_();
    }
    async change(database_id){
        const data = new FormData();
        data.append("id_database", database_id);

        return await new Request("/api/databases/change", "POST", data).Exec_();
    }
    async add(name, description){
        const data = new FormData();
        data.append('name', name);
        data.append('description', description);

        return await new Request("/api/databases/add", "POST", data, false).Exec_();
    }
    async modify(identifier, name, description, state){
        const data = new FormData();
        data.append('identifier', identifier);
        data.append('name', name);
        data.append('description', description);
        if(state != undefined) data.append('state', state);

        return await new Request("/api/databases/modify", "PUT", data).Exec_();
    }
    async delete(identifier){
        return await new Request(`/api/databases/delete?identifier=${identifier}`, "DELETE").Exec_();
    }
    async restore(identifier){
        const data = new FormData();
        data.append('identifier', identifier);

        return await new Request("/api/databases/restore", "PUT", data, false).Exec_();
    }
    async purge(identifier){
        return await new Request(`/api/databases/purge?identifier=${identifier}`, "DEL").Exec_();
    }
    // Deleted databases of the current user. The membership survives the
    // logical delete, so this is the only list where they still show up.
    async readTrash(){
        return await new Request("/api/databases/trash/read").Exec_();
    }
    // The schema travels as a file: the export is a download and the import is a
    // multipart upload of that same document.
    async exportSchema(identifier){
        return await new Request(`/api/databases/schema/export?database-identifier=${encodeURIComponent(identifier)}`).MakeHTTPRequest();
    }
    async importSchema(data){
        return await new Request("/api/databases/schema/import", "POST", data, false).Exec_();
    }
    // The transfer bundle (.structbx) carries the schema, the rows and the
    // physical files of a database in a single download/upload.
    async exportTransfer(identifier){
        return await new Request(`/api/databases/transfer/export?database-identifier=${encodeURIComponent(identifier)}`).MakeHTTPRequest();
    }
    async importTransfer(data){
        return await new Request("/api/databases/transfer/import", "POST", data, false).Exec_();
    }
}
