import { Request } from '../core/http.js';

export class Group{
    async readAll(){
        return await new Request(`/api/general/groups/read`).Exec_();
    }
    async readByIdentifier(identifier){
        return await new Request(`/api/general/groups/read/identifier?identifier=${identifier}`).Exec_();
    }
    async add(group, preset = 'all', copy_from = ''){
        const data = new FormData();
        data.append('group', group);
        data.append('preset', preset);

        if (copy_from)
            data.append('copy_from', copy_from);

        return await new Request("/api/general/groups/add", "POST", data, false).Exec_();
    }
    async modify(identifier, group){
        const data = new FormData();
        data.append('identifier', identifier);
        data.append('group', group);

        return await new Request("/api/general/groups/modify", "PUT", data, false).Exec_();
    }
    async delete(identifier){
        return await new Request(`/api/general/groups/delete?identifier=${identifier}`, "DEL").Exec_();
    }
}
