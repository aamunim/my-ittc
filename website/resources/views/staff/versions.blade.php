@if ($versions->isNotEmpty())
    <details class="versions">
        <summary>আগের সংস্করণ ({{ App\Support\Local::digits($versions->count()) }})</summary>
        <p class="hint">প্রতিবার লেখা বদলালে তার আগেরটা এখানে থাকে, শেষ ২০টা পর্যন্ত। ছবি আর PDF এতে থাকে না।</p>
        <ul class="box">
            @foreach ($versions as $v)
                <li>
                    <div>
                        <b>{{ App\Support\Local::shortDate($v->created_at) }} {{ App\Support\Local::digits($v->created_at->format('g:i A')) }}-এর আগে</b>
                        <small>তখন {{ $v->staff_name }} বদলেছেন: {{ implode(', ', $v->changed) }}</small>
                        <details>
                            <summary>কী লেখা ছিল</summary>
                            <dl>@foreach ($v->changed as $key => $label)<dt>{{ $label }}</dt><dd>{{ App\Support\Html::excerpt($v->data[$key] ?? '', 600) ?: 'ফাঁকা' }}</dd>@endforeach</dl>
                        </details>
                    </div>
                    <form method="post" action="{{ $to($v) }}" data-confirm="এই লেখাগুলো ফিরিয়ে আনবেন? এখনকার লেখাও আগের সংস্করণে থেকে যাবে।">@csrf<button class="btn line small">ফেরান</button></form>
                </li>
            @endforeach
        </ul>
    </details>
@endif
