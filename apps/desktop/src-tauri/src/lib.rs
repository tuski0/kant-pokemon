use tauri::Manager;
mod actions;
mod active_time;
mod auth;
mod boxopen;
mod boxtimer;
mod bubbles;
mod chat;
mod chatwin;
mod connection;
mod creature;
mod display;
mod floatscale;
mod duel;
mod trade;
mod input;
mod mainwin;
mod notify;
mod pals;
mod pet;
mod presence;
mod town;
mod updater;
mod tray;
mod unread;
mod ws;
#[cfg(windows)]
mod win;
mod wincore;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            input::get_input_state,
            input::sync_input_now,
            input::count_own_keys,
            connection::get_connection_state,
            active_time::get_active_time,
            auth::get_auth_state,
            auth::login,
            auth::signup,
            auth::reset_password,
            auth::logout,
            creature::get_server_url,
            creature::get_representative,
            creature::get_representative_form,
            creature::get_representative_shiny,
            creature::get_starter,
            creature::reroll_starter,
            creature::choose_starter,
            creature::get_gift,
            creature::choose_gift,
            creature::get_creatures,
            creature::move_creature,
            creature::set_representative_creature,
            boxtimer::get_box_state,
            boxopen::open_box,
            boxopen::open_box_from_pet,
            boxopen::open_box_for_pal,
            boxopen::hatch_egg,
            boxopen::get_inventory,
            pet::set_pet_box_slot,
            pet::set_pet_content_size,
            pals::set_pal_content_size,
            floatscale::get_float_scale,
            floatscale::set_float_scale,
            pals::get_pal_info,
            chat::chat_call,
            chatwin::toggle_chat_window,
            chatwin::get_chat_target,
            chatwin::close_chat_window,
            chatwin::resize_chat_window,
            chatwin::chat_drag_start,
            chatwin::chat_drag_move,
            chatwin::chat_geometry_commit,
            chatwin::reset_chat_window,
            chatwin::get_chat_pinned,
            chatwin::set_chat_pinned,
            bubbles::bubble_ready,
            bubbles::bubble_empty,
            bubbles::bubble_hover,
            bubbles::get_bubble_mute,
            bubbles::toggle_bubble_mute,
            chatwin::open_chat_from_bubble,
            bubbles::get_bubble_scale,
            bubbles::set_bubble_scale,
            chatwin::set_chat_target,
            unread::get_unread_badge,
            unread::get_unread_snapshot,
            duel::duel_get,
            duel::duel_invite,
            duel::duel_accept,
            duel::duel_decline,
            duel::duel_cancel,
            duel::duel_ready,
            duel::duel_action,
            duel::duel_forfeit,
            trade::trade_get,
            trade::trade_invite,
            trade::trade_accept,
            trade::trade_decline,
            trade::trade_cancel,
            trade::trade_offer,
            trade::trade_confirm,
            town::get_towns,
            town::set_town,
            town::get_trainer,
            town::set_trainer,
            presence::send_position,
            presence::send_presence_hide,
            town::center_heal,
            town::get_moves,
            town::learn_move,
            town::hm_targets,
            town::teach_hm,
            town::get_cds,
            town::cd_targets,
            town::teach_cd,
            town::fly_to,
            town::field_move,
            town::get_evolutions,
            town::get_pokedex,
            town::get_hall,
            town::hall_finish,
            town::claim_dex_reward,
            town::get_last_position,
            town::evolve_creature,
            town::use_bag_item,
            town::wild_get,
            town::wild_start,
            town::wild_fish,
            town::legendaries_get,
            town::legendary_start,
            town::pickups_get,
            town::pickup_take,
            town::berries_get,
            town::berry_pick,
            town::rareball_roll,
            town::rareball_pick,
            town::event_gift,
            town::devroom_certificate,
            town::treasure_get,
            town::treasure_search,
            town::alph_puzzles_get,
            town::alph_puzzle_solve,
            town::alph_hidden_open,
            town::wild_action,
            town::trainers_get,
            town::trainer_start,
            town::get_shop,
            town::buy_item,
            town::get_trainer_name,
            town::set_trainer_name,
            updater::get_app_version,
            updater::update_check,
            updater::update_install,
            mainwin::hide_main,
            mainwin::quit_app,
            mainwin::toggle_main,
            notify::set_chat_open,
            notify::get_chat_notify,
            notify::set_chat_notify
        ])
        .setup(|app| {
            app.manage(updater::PendingUpdate::default());
            app.manage(notify::Unread::default());
            notify::init(app.handle());
            app.manage(std::sync::Arc::new(creature::Representative::default()));
            app.manage(std::sync::Arc::new(boxtimer::BoxShared::default()));
            app.manage(std::sync::Arc::new(presence::PresenceOut::default()));
            display::init(app.handle());
            floatscale::init(app.handle());
            bubbles::init(app.handle());
            chatwin::init(app.handle());
            pet::create(app.handle())?;
            pals::create(app.handle())?;
            tray::create(app.handle())?;
            input::start(app.handle());
            connection::start(app.handle());
            auth::start(app.handle());
            active_time::start(app.handle());
            mainwin::show_at_start(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // 어떤 경로로 종료하든(게임 종료 메뉴, Cmd+Q) 남은 입력을 서버로 보낸다.
            if let tauri::RunEvent::Exit = event {
                input::flush_on_exit(app);
            }
        });
}
