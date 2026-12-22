<?php

namespace App\Http\Controllers;

use App\Models\Message;
use App\Support\Site;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\View\View;

class ContactController extends Controller
{
    public function show(): View
    {
        return view('contact');
    }

    public function send(Request $request, Site $site): RedirectResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:120',
            'contact' => 'required|string|max:160',
            'body' => 'required|string|max:4000',
        ]);
        $done = redirect()->route('contact')->with('sent', true);
        // People do not see this box; programs that fill in every box do.
        if ($request->filled('website')) {
            return $done;
        }
        Message::create($data);

        if ($to = $site->get('email')) {
            $text = "Name: {$data['name']}\nPhone or email: {$data['contact']}\n\n{$data['body']}";
            // The message is already kept for the staff: a mail problem is not the visitor's.
            rescue(fn () => Mail::raw($text, fn ($mail) => $mail->to($to)->subject('New message from the website')));
        }

        return $done;
    }
}
