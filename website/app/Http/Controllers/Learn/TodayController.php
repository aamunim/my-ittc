<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Login;
use App\Support\AppApi;
use App\Support\Learn;
use App\Support\Local;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class TodayController extends Controller
{
    public function show(): View
    {
        return view(Learn::me()->isTeacher() ? 'learn.teacher.today' : 'learn.today');
    }

    /** Opens the gateway's page for what is overdue, as the app does. */
    public function pay(Request $request, AppApi $api): View|RedirectResponse
    {
        $me = Learn::me();
        $token = Login::findOrFail($request->session()->get('learn')['login'])->access_token;
        try {
            $fees = $api->call('GET', "/students/$me->ittc_id/fees", token: $token);
            $me->setFees($fees->json('installments') ?? [], $fees->json('totals.balance'));
            // Without part payments it is the whole due or nothing.
            $payable = (int) ceil($fees->json('totals.payable', 0));
            $amount = $fees->json('online.partial_allowed', true) ? min($me->overdue, $payable) : $payable;
            if ($fees->successful() && $amount <= 0) {
                $me->save();

                return redirect()->route('learn.today')->with('notice', __('Nothing is overdue now.'));
            }
            $answer = $api->call('POST', "/students/$me->ittc_id/pay", ['amount' => $amount], $token);
        } catch (ConnectionException $e) {
            report($e);
            $answer = null;
        }
        $url = $answer?->json('checkout_url');
        if (! is_string($url) || ! str_starts_with($url, 'https://')) {
            return back()->with('notice', $answer?->json('error.code') === 'online_disabled'
                ? __('Paying online is off now. Please pay at the office.')
                : __('The payment page did not open. Please try again, or pay in the MY ITTC app or at the office.'));
        }

        return view('learn.pay', ['url' => $url, 'amount' => Local::money($amount)]);
    }
}
