
#ifndef STRUCTBX_CONTROLLERS_GENERAL_FAVORITES_H
#define STRUCTBX_CONTROLLERS_GENERAL_FAVORITES_H


#include "tools/base_action.h"
#include "tools/function_data.h"

namespace StructBX
{
    namespace Controllers
    {
        namespace General
        {
            class Favorites;
        }
    }
}

using namespace StructBX;


class StructBX::Controllers::General::Favorites : public Tools::FunctionData
{
    public:
        Favorites(Tools::FunctionData& function_data);

    protected:
        struct Read : public Tools::FunctionData
        {
            Read(Tools::FunctionData& function_data);

            void ReadAllFavorites(StructBX::Functions::Action::Ptr action);
        };
        struct Add : public Tools::FunctionData
        {
            Add(Tools::FunctionData& function_data);

            void InsertFavorite(StructBX::Functions::Action::Ptr action);
        };
        struct Delete : public Tools::FunctionData
        {
            Delete(Tools::FunctionData& function_data);

            void DeleteFavorite(StructBX::Functions::Action::Ptr action);
        };

    private:
        Read struct_read_;
        Add struct_add_;
        Delete struct_delete_;
};

#endif //STRUCTBX_CONTROLLERS_GENERAL_FAVORITES_H
