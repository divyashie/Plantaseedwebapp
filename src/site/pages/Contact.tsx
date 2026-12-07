import React, { useState } from 'react';
import emailjs from '@emailjs/browser';
import { contact, PageHead, usePageSeo, waBase, WhatsAppIcon } from '../shared';

export default function Contact() {
  usePageSeo(
    'Contact',
    'Ask Danielle about plant availability, pickup in Cascavelle or collaborations. WhatsApp is the quickest way to reach her.',
    '/contact',
  );

  return (
    <>
      <PageHead
        eyebrow="Contact"
        title="Have a question? Say hello"
        lede="WhatsApp is the quickest way to reach Danielle. For anything longer, send a note below."
      />
      <section className="ps-section ps-section--top">
        <div className="ps-wrap ps-contact">
          <ContactForm />
          <aside className="ps-contact-card">
            <h2>Reach Danielle</h2>
            <a className="ps-btn ps-btn--wa ps-btn--block" href={waBase} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon />
              {contact.whatsappDisplay}
            </a>
            <dl>
              <div>
                <dt>Email</dt>
                <dd>
                  <a href={`mailto:${contact.email}`}>{contact.email}</a>
                </dd>
              </div>
              <div>
                <dt>Facebook</dt>
                <dd>
                  <a href={contact.facebook} target="_blank" rel="noopener noreferrer">
                    {contact.facebookDisplay}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Pickup</dt>
                <dd>
                  {contact.pickupLocation}, Mauritius ·{' '}
                  <a href={contact.pickupMapUrl} target="_blank" rel="noopener noreferrer">
                    Directions
                  </a>
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </section>
    </>
  );
}

function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID || '';
  const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID || '';
  const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY || '';

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setStatus({ ok: false, text: 'Please enter a valid email address so Danielle can reply.' });
      return;
    }
    if (!message.trim()) {
      setStatus({ ok: false, text: 'Please write a short message.' });
      return;
    }
    if (!serviceId || !templateId || !publicKey) {
      // email sending isn't set up: hand the message to the visitor's mail app instead
      const body = `${message.trim()}\n\n${name.trim()} <${email.trim()}>`;
      window.location.href = `mailto:${contact.email}?subject=${encodeURIComponent('Plant a Seed enquiry')}&body=${encodeURIComponent(body)}`;
      setStatus({ ok: true, text: 'Your email app should open with the message ready to send.' });
      return;
    }
    setSending(true);
    setStatus(null);
    try {
      emailjs.init(publicKey);
      await emailjs.send(serviceId, templateId, { from_name: name.trim(), reply_to: email.trim(), message: message.trim() });
      setStatus({ ok: true, text: 'Thank you, your message is on its way to Danielle.' });
      setName('');
      setEmail('');
      setMessage('');
    } catch {
      setStatus({ ok: false, text: 'Something went wrong sending that. Please try again, or message Danielle on WhatsApp.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="ps-form" onSubmit={submit} noValidate>
      <div className="ps-form-row">
        <label>
          <span>Name</span>
          <input type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        </label>
        <label>
          <span>Email</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </label>
      </div>
      <label>
        <span>Message</span>
        <textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Ask about a plant, pickup, or anything else" />
      </label>
      <div className="ps-form-foot">
        <button type="submit" className="ps-btn" disabled={sending}>
          {sending ? 'Sending…' : 'Send message'}
        </button>
        {status ? (
          <p className={`ps-form-status${status.ok ? ' is-ok' : ' is-err'}`} role="status">
            {status.text}
          </p>
        ) : null}
      </div>
    </form>
  );
}
